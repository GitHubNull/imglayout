<script setup lang="ts">
// 图片编辑浮动工具条（常驻舞台右上角，未选中时禁用）：
// 裁剪 / ±90° 旋转 / 水平垂直翻转 / 重置变换 / 替换图像 / 扩展（复制）/ 删除
// 图标为自绘 SVG（toolIcons.ts），primeicons 无对应语义字形。
import { useStitchStore } from '../../stores/stitch'
import { TOOL_ICONS } from './toolIcons'

const emit = defineEmits<{ crop: []; replace: [] }>()

const stitch = useStitchStore()

interface Tool {
  key: string
  title: string
  danger?: boolean
  run: () => void
}

const tools: Tool[] = [
  { key: 'crop', title: '裁剪', run: () => emit('crop') },
  { key: 'rotateCcw', title: '向左旋转 90°', run: () => stitch.rotateItem(stitch.selectedId!, -90) },
  { key: 'rotateCw', title: '向右旋转 90°', run: () => stitch.rotateItem(stitch.selectedId!, 90) },
  { key: 'flipH', title: '水平翻转', run: () => stitch.flipItem(stitch.selectedId!, 'h') },
  { key: 'flipV', title: '垂直翻转', run: () => stitch.flipItem(stitch.selectedId!, 'v') },
  { key: 'reset', title: '重置变换（旋转/翻转/裁剪）', run: () => stitch.resetItem(stitch.selectedId!) },
  { key: 'replace', title: '替换图像（保留摆放位置）', run: () => emit('replace') },
  { key: 'duplicate', title: '扩展（复制副本）', run: () => stitch.duplicateItem(stitch.selectedId!) },
  { key: 'remove', title: '删除此图', danger: true, run: () => stitch.removeItems([stitch.selectedId!]) },
]
</script>

<template>
  <div class="float-toolbar" :class="{ idle: !stitch.selectedId }">
    <button
      v-for="t in tools"
      :key="t.key"
      type="button"
      class="tool-btn"
      :class="{ danger: t.danger }"
      :title="t.title"
      :aria-label="t.title"
      :disabled="!stitch.selectedId"
      @click="t.run"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        v-html="TOOL_ICONS[t.key]"
      />
    </button>
  </div>
</template>

<style scoped>
.float-toolbar {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border-radius: 8px;
  background: var(--p-content-background);
  border: 1px solid var(--p-content-border-color);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
}
.float-toolbar.idle {
  opacity: 0.75;
}
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--p-primary-color);
  cursor: pointer;
}
.tool-btn svg {
  width: 17px;
  height: 17px;
}
.tool-btn:hover:not(:disabled) {
  background: var(--p-content-hover-background, rgba(127, 127, 127, 0.14));
}
.tool-btn:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 1px;
}
.tool-btn:disabled {
  color: var(--p-text-muted-color);
  opacity: 0.5;
  cursor: default;
}
.tool-btn.danger {
  color: var(--p-red-500);
}
</style>
