<script setup lang="ts">
// 拼接模式主视图：工具条 / 舞台（含浮动操作条与 PDF 翻页）/ 参数面板 / 缩略图条 / 状态栏。
// 与排版模式（EditorView）相互独立，共享资产池与主题设置。
import { computed, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import StitchStage from '../components/stitch/StitchStage.vue'
import FloatToolbar from '../components/stitch/FloatToolbar.vue'
import ThumbStrip from '../components/stitch/ThumbStrip.vue'
import ParamsPanel from '../components/stitch/ParamsPanel.vue'
import StitchStatusBar from '../components/stitch/StitchStatusBar.vue'
import StitchExportDialog from '../components/stitch/StitchExportDialog.vue'
import CropDialog from '../components/stitch/CropDialog.vue'
import ImageViewerDialog from '../components/stitch/ImageViewerDialog.vue'
import ModeSwitch from '../components/toolbar/ModeSwitch.vue'
import { useStitchView } from '../composables/useStitchView'
import { useStitchFile } from '../composables/useStitchFile'
import { useAssetsStore } from '../stores/assets'
import { useSettingsStore } from '../stores/settings'
import { useStitchStore } from '../stores/stitch'
import { effectiveSize, layoutFree, layoutStatic } from '../lib/stitch/geom'
import { pageOfItem, pdfPageCount } from '../components/stitch/drawStitch'
import type { AssetEntry } from '../types/layout'

const stitch = useStitchStore()
const assets = useAssetsStore()
const settings = useSettingsStore()
const view = useStitchView()
const stitchFile = useStitchFile()

const stageRef = ref<InstanceType<typeof StitchStage> | null>(null)
const exportDialog = ref(false)
const cropDialog = ref(false)
const viewerDialog = ref(false)
const viewerItemId = ref<string | null>(null)
const pageIndex = ref(0)
const copying = ref(false)
const copied = ref(false)

async function copyImage() {
  if (copying.value || stitch.doc.items.length === 0) return
  copying.value = true
  try {
    const used = new Set(stitch.doc.items.map((i) => i.assetId))
    await invoke('stitch_copy_image_cmd', {
      doc: stitch.doc,
      assets: assets.asList().filter((a) => used.has(a.assetId)),
    })
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch (err) {
    window.alert(`复制失败：${err}`)
  } finally {
    copying.value = false
  }
}

const darkMode = computed({
  get: () => settings.theme === 'dark',
  set: (v: boolean) => {
    settings.theme = v ? 'dark' : 'light'
  },
})

/** 静态拼接场景（输出像素）；PDF 输出时置空（舞台画纸张预览） */
const scene = computed(() => {
  const doc = stitch.doc
  if (doc.output !== 'image' || doc.items.length === 0) return { w: 0, h: 0, placed: [] }
  const sizes: Array<[number, number]> = doc.items.map((item) => {
    const e = assets.entries.get(item.assetId)
    if (!e) return [800, 600]
    const eff = effectiveSize(e.widthPx, e.heightPx, item)
    return [eff.w, eff.h]
  })
  if (doc.image.direction === 'free') return layoutFree(doc.image, doc.items)
  return layoutStatic(doc.image, sizes)
})

const pageCount = computed(() => pdfPageCount(stitch.doc))
watch(pageCount, (n) => {
  pageIndex.value = Math.max(0, Math.min(n - 1, pageIndex.value))
})

/** 选中图所在页（PDF 且选中时）。选中/调序/改格数都会让它变化 → 舞台自动跟随。 */
const selectedPage = computed(() => {
  const id = stitch.selectedId
  if (!id || stitch.doc.output !== 'pdf') return null
  const idx = stitch.doc.items.findIndex((i) => i.id === id)
  return idx < 0 ? null : pageOfItem(stitch.doc, idx)
})
watch(selectedPage, (p) => {
  if (p === null) return
  pageIndex.value = Math.max(0, Math.min(pageCount.value - 1, p))
})

/** 点缩略图跳到该图所在页；点已选中的图（选中页未变、watch 不触发）也走这里。 */
function jumpToItem(id: string) {
  if (stitch.doc.output !== 'pdf') return
  const idx = stitch.doc.items.findIndex((i) => i.id === id)
  if (idx < 0) return
  pageIndex.value = Math.max(0, Math.min(pageCount.value - 1, pageOfItem(stitch.doc, idx)))
}

async function importPhotos() {
  const paths = await open({
    multiple: true,
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff'] }],
  })
  if (!paths) return
  const list = paths as string[]
  if (list.length === 0) return
  const result = await invoke<{ entries: AssetEntry[]; errors: string[] }>('import_assets', { paths: list })
  assets.addAll(result.entries)
  stitch.addAssetsAsItems(result.entries)
  if (result.errors.length) {
    window.alert(`以下 ${result.errors.length} 张照片导入失败，其余已导入：\n${result.errors.join('\n')}`)
  }
}

/** 替换选中图的图像：选一张新图导入后换 assetId，摆放位置保留 */
async function replaceImage() {
  const id = stitch.selectedId
  if (!id) return
  const path = await open({
    multiple: false,
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff'] }],
  })
  if (typeof path !== 'string') return
  const result = await invoke<{ entries: AssetEntry[]; errors: string[] }>('import_assets', {
    paths: [path],
  })
  if (result.entries.length === 0) {
    window.alert(`替换失败：${result.errors.join('\n') || '无法读取该图片'}`)
    return
  }
  assets.addAll(result.entries)
  stitch.replaceItemAsset(id, result.entries[0].assetId)
}
</script>

<template>
  <div class="stitch-view">
    <header class="toolbar">
      <ModeSwitch />
      <Button label="导入照片" icon="pi pi-images" @click="importPhotos" />
      <Button icon="pi pi-folder-open" text title="打开拼接工程" @click="stitchFile.openProject" />
      <Button icon="pi pi-save" text title="保存拼接工程" @click="stitchFile.saveProject" />
      <Button label="另存为" text size="small" @click="stitchFile.saveProjectAs" />
      <Button icon="pi pi-undo" text :disabled="stitch.undoStack.length === 0" title="撤销" @click="stitch.undo" />
      <Button icon="pi pi-refresh" text :disabled="stitch.redoStack.length === 0" title="重做" @click="stitch.redo" />
      <div class="spacer" />
      <span class="zoom">暗色</span>
      <ToggleSwitch v-model="darkMode" title="切换亮/暗主题" />
      <Button
        v-if="stitch.doc.output === 'image'"
        :label="copied ? '已复制' : '复制图片'"
        icon="pi pi-clipboard"
        text
        :disabled="stitch.doc.items.length === 0 || copying"
        title="把拼接结果复制到系统剪贴板"
        @click="copyImage"
      />
      <Button label="导出…" icon="pi pi-download" :disabled="stitch.doc.items.length === 0" @click="exportDialog = true" />
    </header>

    <div class="main">
      <div class="stage-wrap">
        <StitchStage ref="stageRef" :view="view" :scene="scene" :page-index="pageIndex" />
        <FloatToolbar @crop="cropDialog = true" @replace="replaceImage" />
        <div v-if="stitch.doc.output === 'pdf' && pageCount > 1" class="page-nav">
          <Button icon="pi pi-chevron-left" text rounded :disabled="pageIndex === 0" title="上一页" @click="pageIndex--" />
          <span>{{ pageIndex + 1 }} / {{ pageCount }}</span>
          <Button icon="pi pi-chevron-right" text rounded :disabled="pageIndex >= pageCount - 1" title="下一页" @click="pageIndex++" />
        </div>
      </div>
      <aside class="side">
        <ParamsPanel />
      </aside>
    </div>

    <ThumbStrip @preview="(id) => { viewerItemId = id; viewerDialog = true }" @select="jumpToItem" />
    <StitchStatusBar :view="view" :scene="scene" :stage="stageRef" />
    <StitchExportDialog v-model="exportDialog" :scene="scene" />
    <CropDialog v-model="cropDialog" :item-id="stitch.selectedId" />
    <ImageViewerDialog v-model="viewerDialog" :item-id="viewerItemId" />
  </div>
</template>

<style scoped>
.stitch-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
}
.spacer {
  flex: 1;
}
.zoom {
  font-size: 12px;
  color: var(--p-text-muted-color);
  padding: 0 8px;
  white-space: nowrap;
}
.main {
  flex: 1;
  display: flex;
  min-height: 0;
}
.stage-wrap {
  position: relative;
  flex: 1;
  min-width: 280px;
}
.side {
  width: 300px;
  flex-shrink: 0;
  border-left: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  overflow-y: auto;
  overflow-x: hidden;
}
@media (max-width: 1280px) {
  .side {
    width: 240px;
  }
}
.page-nav {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 8px;
  background: var(--p-content-background);
  border: 1px solid var(--p-content-border-color);
  font-size: 12px;
  color: var(--p-text-muted-color);
}
</style>
