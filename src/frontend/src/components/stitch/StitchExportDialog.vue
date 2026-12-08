<script setup lang="ts">
// 拼接导出弹窗：配置 → 导出中 → 失败/完成 四态（镜像 EditorView 导出弹窗交互）
import { computed, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open, save } from '@tauri-apps/plugin-dialog'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'
import { pdfPageCount } from './drawStitch'

const props = defineProps<{ scene: { w: number; h: number } }>()
const visible = defineModel<boolean>({ required: true })

const stitch = useStitchStore()
const assets = useAssetsStore()

const exporting = ref(false)
const exportDone = ref(0)
const exportTotal = ref(0)
const exportError = ref('')
const writtenPaths = ref<string[]>([])
const format = ref<'jpeg' | 'png'>('jpeg')
const quality = ref(95)
const prefix = ref('拼接')

// 重开弹窗时回到配置态
watch(visible, (v) => {
  if (!v) return
  exporting.value = false
  exportError.value = ''
  writtenPaths.value = []
})

/** 静态输出超 150MP 需确认（后端 400MP 硬拒） */
const CONFIRM_PIXELS = 150_000_000

const formatOptions = [
  { label: 'JPEG', value: 'jpeg' as const },
  { label: 'PNG', value: 'png' as const },
]

const summary = computed(() => {
  const n = stitch.doc.items.length
  if (stitch.doc.output === 'image') {
    return `${n} 张图 → 单张 ${props.scene.w} × ${props.scene.h} px 图片`
  }
  const pdf = stitch.doc.pdf
  return `${n} 张图 → ${pdfPageCount(stitch.doc)} 页 · ${pdf.paper.toUpperCase()} ${
    pdf.landscape ? '横版' : '竖版'
  } · ${pdf.exportMode === 'merged' ? '合并为单个 PDF' : '每页单独 PDF'}`
})

const hugeOutput = computed(
  () => stitch.doc.output === 'image' && props.scene.w * props.scene.h > CONFIRM_PIXELS,
)

function referencedAssets() {
  const used = new Set(stitch.doc.items.map((i) => i.assetId))
  return assets.asList().filter((a) => used.has(a.assetId))
}

async function confirmExport() {
  if (stitch.doc.items.length === 0) return
  if (hugeOutput.value) {
    const mp = Math.round((props.scene.w * props.scene.h) / 1_000_000)
    if (!window.confirm(`输出约 ${mp} 百万像素，可能占用大量内存且多数软件无法打开。仍要导出？`)) return
  }
  let outPath: string | null = null
  let outDir: string | null = null
  if (stitch.doc.output === 'image') {
    const ext = format.value === 'jpeg' ? 'jpg' : 'png'
    outPath = await save({
      defaultPath: `拼接-${props.scene.w}x${props.scene.h}.${ext}`,
      filters: [{ name: '图片', extensions: [ext] }],
    })
  } else if (stitch.doc.pdf.exportMode === 'merged') {
    outPath = await save({
      defaultPath: '拼接.pdf',
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    })
  } else {
    const dir = await open({ directory: true, title: '选择逐页 PDF 的输出目录' })
    outDir = typeof dir === 'string' ? dir : null
  }
  if (!outPath && !outDir) return
  exporting.value = true
  exportError.value = ''
  writtenPaths.value = []
  exportDone.value = 0
  exportTotal.value = stitch.doc.items.length
  const unlisten = await listen<{ done: number; total: number }>('stitch-export-progress', (e) => {
    exportDone.value = e.payload.done
    exportTotal.value = e.payload.total
  })
  try {
    if (stitch.doc.output === 'image') {
      await invoke('stitch_export_image_cmd', {
        doc: stitch.doc,
        assets: referencedAssets(),
        outPath,
        format: format.value,
        quality: quality.value,
      })
      writtenPaths.value = [outPath!]
    } else {
      writtenPaths.value = await invoke<string[]>('stitch_export_pdf_cmd', {
        doc: stitch.doc,
        assets: referencedAssets(),
        outPath,
        outDir,
        prefix: prefix.value,
      })
    }
  } catch (err) {
    exportError.value = String(err)
  } finally {
    exporting.value = false
    unlisten()
  }
}

async function openExportFolder() {
  if (!writtenPaths.value.length) return
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener')
  await revealItemInDir(writtenPaths.value[0])
}

function close() {
  visible.value = false
}
</script>

<template>
  <Dialog v-model:visible="visible" header="导出" :closable="!exporting" :modal="true" :style="{ width: '440px' }">
    <div class="export-body">
      <template v-if="exporting">
        <p>正在导出…（{{ exportDone }}/{{ exportTotal }}）</p>
        <ProgressBar :value="exportTotal ? (exportDone / exportTotal) * 100 : 0" />
      </template>
      <template v-else-if="exportError">
        <p class="error">导出失败：{{ exportError }}</p>
        <div class="row">
          <Button label="重试" @click="confirmExport" />
          <Button label="关闭" text @click="close" />
        </div>
      </template>
      <template v-else-if="writtenPaths.length">
        <p v-if="writtenPaths.length === 1">导出完成：{{ writtenPaths[0] }}</p>
        <template v-else>
          <p>导出完成，共 {{ writtenPaths.length }} 个文件：</p>
          <ul class="path-list">
            <li v-for="p in writtenPaths" :key="p">{{ p }}</li>
          </ul>
        </template>
        <div class="row">
          <Button label="打开所在文件夹" icon="pi pi-folder" @click="openExportFolder" />
          <Button label="关闭" text @click="close" />
        </div>
      </template>
      <template v-else>
        <template v-if="stitch.doc.output === 'image'">
          <label class="field">
            <span>格式</span>
            <SelectButton
              v-model="format"
              :options="formatOptions"
              option-label="label"
              option-value="value"
              :allow-empty="false"
              class="w-full"
            />
          </label>
          <label v-if="format === 'jpeg'" class="field">
            <span>质量：{{ quality }}</span>
            <Slider v-model="quality" :min="60" :max="100" class="w-full" />
          </label>
        </template>
        <label v-else-if="stitch.doc.pdf.exportMode === 'perPage'" class="field">
          <span>文件名前缀（输出「前缀-001.pdf」…）</span>
          <InputText v-model="prefix" class="w-full" placeholder="拼接" />
        </label>
        <p class="px-hint">{{ summary }}</p>
        <p v-if="hugeOutput" class="error">输出像素较大，导出前将再次确认</p>
        <div class="row">
          <Button label="开始导出" icon="pi pi-download" :disabled="stitch.doc.items.length === 0" @click="confirmExport" />
          <Button label="取消" text @click="close" />
        </div>
      </template>
    </div>
  </Dialog>
</template>

<style scoped>
.export-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--p-text-muted-color);
}
.px-hint {
  font-size: 12px;
  color: var(--p-text-muted-color);
}
.error {
  color: var(--p-red-500);
}
.row {
  display: flex;
  gap: 8px;
}
.path-list {
  margin: 0;
  padding-left: 18px;
  max-height: 160px;
  overflow-y: auto;
  font-size: 12px;
  color: var(--p-text-muted-color);
  word-break: break-all;
}
.w-full {
  width: 100%;
}
</style>
