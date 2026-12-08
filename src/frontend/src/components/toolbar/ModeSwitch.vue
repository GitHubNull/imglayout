<script setup lang="ts">
// 应用模式切换：排版（相框画布）/ 拼接（图片拼接与转 PDF），两模式相互独立
import { computed } from 'vue'
import { useSettingsStore } from '../../stores/settings'

const settings = useSettingsStore()

const options = [
  { label: '排版', value: 'layout' as const, icon: 'pi pi-th-large' },
  { label: '拼接', value: 'stitch' as const, icon: 'pi pi-clone' },
]

const mode = computed({
  get: () => settings.appMode,
  set: (v: 'layout' | 'stitch') => {
    settings.appMode = v
    settings.persist()
  },
})
</script>

<template>
  <SelectButton
    v-model="mode"
    :options="options"
    option-label="label"
    option-value="value"
    :allow-empty="false"
    size="small"
    class="mode-switch"
  >
    <template #option="{ option }">
      <i :class="option.icon" /> {{ option.label }}
    </template>
  </SelectButton>
</template>

<style scoped>
.mode-switch {
  margin-right: 8px;
}
</style>
