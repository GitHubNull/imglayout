<script setup lang="ts">
// 模板拼接的每页格数选择：悬停预览 N×M，点击确定（1~4 行×列）
import { ref } from 'vue'

const props = defineProps<{ rows: number; cols: number }>()
const emit = defineEmits<{ change: [rows: number, cols: number] }>()

const MAX = 4
const hover = ref<{ r: number; c: number } | null>(null)

function pick(r: number, c: number) {
  emit('change', r, c)
}

function active(r: number, c: number): boolean {
  if (hover.value) return r <= hover.value.r && c <= hover.value.c
  return r <= props.rows && c <= props.cols
}
</script>

<template>
  <div class="tpl-picker" @mouseleave="hover = null">
    <div
      v-for="r in MAX"
      :key="r"
      class="tpl-row"
    >
      <span
        v-for="c in MAX"
        :key="c"
        class="tpl-cell"
        :class="{ active: active(r, c) }"
        @mouseenter="hover = { r, c }"
        @click="pick(r, c)"
      />
    </div>
    <span class="tpl-label">{{ hover ? `${hover.r} × ${hover.c}` : `${rows} × ${cols}` }}</span>
  </div>
</template>

<style scoped>
.tpl-picker {
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-start;
}
.tpl-row {
  display: flex;
  gap: 3px;
}
.tpl-cell {
  width: 22px;
  height: 22px;
  border-radius: 3px;
  border: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  cursor: pointer;
}
.tpl-cell.active {
  background: var(--p-primary-color);
  border-color: var(--p-primary-color);
}
.tpl-label {
  font-size: 12px;
  color: var(--p-text-muted-color);
}
</style>
