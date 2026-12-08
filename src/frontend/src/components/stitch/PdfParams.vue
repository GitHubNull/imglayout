<script setup lang="ts">
// PDF 拼接参数：分页/模板 / 纸张与方向 / 页边距 / 每页格数 / 导出方式 / 重编码质量
import { computed } from 'vue'
import { useStitchStore } from '../../stores/stitch'
import { pdfPageCount } from './drawStitch'
import TemplatePicker from './TemplatePicker.vue'
import type { PaperKind, PdfExportMode, PdfStitchMode } from '../../types/stitch'

const stitch = useStitchStore()
const cfg = computed(() => stitch.doc.pdf)

const modeOptions = [
  { label: '分页拼接', value: 'paged' as PdfStitchMode },
  { label: '模板拼接', value: 'template' as PdfStitchMode },
]
const paperOptions = [
  { label: 'A3', value: 'a3' as PaperKind },
  { label: 'A4', value: 'a4' as PaperKind },
  { label: 'A5', value: 'a5' as PaperKind },
]
const exportModeOptions = [
  { label: '合并为单个 PDF', value: 'merged' as PdfExportMode },
  { label: '每页单独 PDF', value: 'perPage' as PdfExportMode },
]

const pageCount = computed(() => pdfPageCount(stitch.doc))
const landscape = computed({
  get: () => cfg.value.landscape,
  set: (v: boolean) => stitch.updatePdfConfig({ landscape: v }),
})
</script>

<template>
  <div class="params">
    <label class="field">
      <span>拼接方式</span>
      <SelectButton
        :model-value="cfg.mode"
        :options="modeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
        @update:model-value="(v) => stitch.updatePdfConfig({ mode: v })"
      />
      <small class="hint">分页：每张图一页；模板：每页按格数排多张（如身份证正反面）</small>
    </label>
    <label class="field">
      <span>纸张</span>
      <SelectButton
        :model-value="cfg.paper"
        :options="paperOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
        @update:model-value="(v) => stitch.updatePdfConfig({ paper: v })"
      />
    </label>
    <label class="switch-row">
      <span>横向纸张</span>
      <ToggleSwitch v-model="landscape" />
    </label>
    <label class="field">
      <span>页边距 (mm)</span>
      <InputNumber
        :model-value="cfg.marginMm"
        :min="0"
        :max="50"
        :max-fraction-digits="1"
        class="w-full"
        @update:model-value="(v) => stitch.updatePdfConfig({ marginMm: Math.max(0, v ?? 0) })"
      />
    </label>
    <label v-if="cfg.mode === 'template'" class="field">
      <span>每页格数（行 × 列）</span>
      <TemplatePicker
        :rows="cfg.rows"
        :cols="cfg.cols"
        @change="(r, c) => stitch.updatePdfConfig({ rows: r, cols: c })"
      />
    </label>
    <label class="field">
      <span>导出方式</span>
      <SelectButton
        :model-value="cfg.exportMode"
        :options="exportModeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
        @update:model-value="(v) => stitch.updatePdfConfig({ exportMode: v })"
      />
    </label>
    <label class="field">
      <span>重编码质量：{{ cfg.quality }}</span>
      <Slider
        :model-value="cfg.quality"
        :min="60"
        :max="100"
        class="w-full"
        @update:model-value="(v) => stitch.updatePdfConfig({ quality: Array.isArray(v) ? v[0] : v })"
      />
      <small class="hint">未旋转/翻转/裁剪的 JPEG 原图按原字节嵌入，不受质量影响</small>
    </label>
    <p class="px-info">
      共 {{ stitch.doc.items.length }} 张图 → {{ pageCount }} 页 · {{ cfg.paper.toUpperCase() }}
      {{ cfg.landscape ? '横版' : '竖版' }}
    </p>
  </div>
</template>

<style scoped>
.params {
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
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--p-text-muted-color);
}
.hint {
  font-size: 11px;
  color: var(--p-text-muted-color);
}
.px-info {
  font-size: 12px;
  color: var(--p-text-muted-color);
  line-height: 1.5;
}
.w-full {
  width: 100%;
}
</style>
