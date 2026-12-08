<script setup lang="ts">
// 静态图拼接参数：方向 / 尺寸模式 / 网格行列 / 边框间距 / 背景色
import { computed, ref, watch } from 'vue'
import { useStitchStore } from '../../stores/stitch'
import { normalizeHexColor } from '../../lib/hexcolor'
import type { Spacing, StitchDirection, SizeMode, SpacingUnit } from '../../types/stitch'

const stitch = useStitchStore()
const cfg = computed(() => stitch.doc.image)

const directionOptions = [
  { label: '垂直', value: 'vertical' as StitchDirection },
  { label: '水平', value: 'horizontal' as StitchDirection },
  { label: '网格', value: 'grid' as StitchDirection },
  { label: '自由', value: 'free' as StitchDirection },
]
const sizeModeOptions = [
  { label: '统一尺寸', value: 'uniform' as SizeMode },
  { label: '原始尺寸', value: 'original' as SizeMode },
]
const unitOptions = [
  { label: 'px', value: 'px' as SpacingUnit },
  { label: '%', value: 'percent' as SpacingUnit },
]
const sizeModeHint = computed(() =>
  cfg.value.direction === 'horizontal'
    ? '统一尺寸：各图按最小高度等比缩放（不放大）'
    : '统一尺寸：各图按最小宽度等比缩放（不放大）',
)

function setSpacing(key: 'gap' | 'border', patch: Partial<Spacing>) {
  const cur = cfg.value[key]
  const next = { ...cur, ...patch }
  next.value = Math.max(0, next.value)
  stitch.updateImageConfig({ [key]: next } as Partial<typeof cfg.value>)
}

// 背景色：色块按钮 + Popover 内联取色（点击外部自动收起）；拖动过程只改草稿，change 才落库记历史
const bgPopover = ref()
const bgDraft = ref(stitch.doc.image.background)
watch(
  () => stitch.doc.image.background,
  (v) => (bgDraft.value = v),
)
function commitBackground() {
  stitch.updateImageConfig({ background: normalizeHexColor(bgDraft.value, '#FFFFFF') })
}
</script>

<template>
  <div class="params">
    <label class="field">
      <span>拼接方向</span>
      <SelectButton
        :model-value="cfg.direction"
        :options="directionOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
        @update:model-value="(v) => stitch.updateImageConfig({ direction: v })"
      />
    </label>
    <label v-if="cfg.direction !== 'free'" class="field">
      <span>尺寸模式</span>
      <SelectButton
        :model-value="cfg.sizeMode"
        :options="sizeModeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
        @update:model-value="(v) => stitch.updateImageConfig({ sizeMode: v })"
      />
      <small class="hint">{{ sizeModeHint }}</small>
    </label>
    <div v-if="cfg.direction === 'grid'" class="row-2">
      <label class="field">
        <span>行数</span>
        <InputNumber
          :model-value="cfg.rows"
          :min="1"
          :max="20"
          fluid
          @update:model-value="(v) => stitch.updateImageConfig({ rows: Math.max(1, v ?? 1) })"
        />
      </label>
      <label class="field">
        <span>列数</span>
        <InputNumber
          :model-value="cfg.cols"
          :min="1"
          :max="20"
          fluid
          @update:model-value="(v) => stitch.updateImageConfig({ cols: Math.max(1, v ?? 1) })"
        />
      </label>
    </div>
    <p v-if="cfg.direction === 'grid'" class="hint">超出 行×列 容量的图片不参与拼接</p>
    <label v-if="cfg.direction !== 'free'" class="field">
      <span>图片间距</span>
      <div class="spacing-input">
        <InputNumber
          :model-value="cfg.gap.value"
          :min="0"
          :max="cfg.gap.unit === 'px' ? 2000 : 100"
          fluid
          @update:model-value="(v) => setSpacing('gap', { value: v ?? 0 })"
        />
        <SelectButton
          :model-value="cfg.gap.unit"
          :options="unitOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          size="small"
          @update:model-value="(v) => setSpacing('gap', { unit: v })"
        />
      </div>
    </label>
    <label class="field">
      <span>外边框</span>
      <div class="spacing-input">
        <InputNumber
          :model-value="cfg.border.value"
          :min="0"
          :max="cfg.border.unit === 'px' ? 2000 : 100"
          fluid
          @update:model-value="(v) => setSpacing('border', { value: v ?? 0 })"
        />
        <SelectButton
          :model-value="cfg.border.unit"
          :options="unitOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          size="small"
          @update:model-value="(v) => setSpacing('border', { unit: v })"
        />
      </div>
    </label>
    <p v-if="cfg.gap.unit === 'percent' || cfg.border.unit === 'percent'" class="hint">
      百分比基准：间距按相邻图尺寸、边框按内容尺寸换算（详见使用教程）
    </p>
    <label class="field">
      <span>背景色</span>
      <button type="button" class="bg-swatch" @click="bgPopover.toggle($event)">
        <span class="swatch-color" :style="{ background: cfg.background }" />
        <span class="swatch-hex">{{ cfg.background }}</span>
        <i class="pi pi-angle-down" />
      </button>
      <Popover ref="bgPopover">
        <ColorPicker v-model="bgDraft" inline @change="commitBackground" />
      </Popover>
    </label>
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
.row-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.hint {
  font-size: 11px;
  color: var(--p-text-muted-color);
}
.spacing-input {
  display: flex;
  align-items: stretch;
  gap: 6px;
}
.spacing-input > :first-child {
  flex: 1;
  min-width: 0;
}
.bg-swatch {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: 1px solid var(--p-content-border-color);
  border-radius: 6px;
  background: var(--p-content-background);
  color: var(--p-text-color);
  cursor: pointer;
  font-size: 12px;
}
.bg-swatch:hover {
  border-color: var(--p-primary-color);
}
.swatch-color {
  width: 28px;
  height: 18px;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.25);
  flex-shrink: 0;
}
.swatch-hex {
  flex: 1;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
.w-full {
  width: 100%;
}
</style>
