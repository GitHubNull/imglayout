<script setup lang="ts">
// 拼接参数面板：输出类型（图片 / PDF）+ 对应参数组
import { computed } from 'vue'
import { useStitchStore } from '../../stores/stitch'
import type { OutputType } from '../../types/stitch'
import ImageParams from './ImageParams.vue'
import PdfParams from './PdfParams.vue'

const stitch = useStitchStore()

const outputOptions = [
  { label: '图片', value: 'image' as OutputType, icon: 'pi pi-image' },
  { label: 'PDF', value: 'pdf' as OutputType, icon: 'pi pi-file-pdf' },
]
const output = computed({
  get: () => stitch.doc.output,
  set: (v: OutputType) => stitch.setOutput(v),
})
</script>

<template>
  <div class="panel-body">
    <label class="field">
      <span>输出类型</span>
      <SelectButton
        v-model="output"
        :options="outputOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="w-full"
      >
        <template #option="{ option }">
          <i :class="option.icon" /> {{ option.label }}
        </template>
      </SelectButton>
    </label>
    <ImageParams v-if="stitch.doc.output === 'image'" />
    <PdfParams v-else />
  </div>
</template>

<style scoped>
.panel-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--p-text-muted-color);
}
.w-full {
  width: 100%;
}
</style>
