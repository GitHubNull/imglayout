<script setup lang="ts">
// 拼接状态栏：图片数 / 输出估算 / 缩放控制
import { computed } from 'vue'
import { useStitchStore } from '../../stores/stitch'
import { pdfPageCount } from './drawStitch'
import type { useStitchView } from '../../composables/useStitchView'

const props = defineProps<{
  view: ReturnType<typeof useStitchView>
  scene: { w: number; h: number }
  stage: { fitView: () => void; zoomStep: (f: number) => void } | null
}>()

const stitch = useStitchStore()

const summary = computed(() => {
  const n = stitch.doc.items.length
  if (n === 0) return '尚未添加图片'
  if (stitch.doc.output === 'image') {
    return `${n} 张图 · 输出 ${props.scene.w} × ${props.scene.h} px`
  }
  const pdf = stitch.doc.pdf
  return `${n} 张图 → ${pdfPageCount(stitch.doc)} 页 · ${pdf.paper.toUpperCase()} ${pdf.landscape ? '横版' : '竖版'} · ${
    pdf.exportMode === 'merged' ? '合并导出' : '逐页导出'
  }`
})
</script>

<template>
  <footer class="status-bar">
    <span class="summary">{{ summary }}</span>
    <div class="spacer" />
    <Button icon="pi pi-minus" text size="small" title="缩小" @click="stage?.zoomStep(1 / 1.25)" />
    <span class="zoom">{{ view.zoomPercent.value }}%</span>
    <Button icon="pi pi-plus" text size="small" title="放大" @click="stage?.zoomStep(1.25)" />
    <Button icon="pi pi-window-maximize" text size="small" title="适应窗口" @click="stage?.fitView()" />
  </footer>
</template>

<style scoped>
.status-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 12px;
  border-top: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  font-size: 12px;
  color: var(--p-text-muted-color);
  min-height: 30px;
}
.spacer {
  flex: 1;
}
.zoom {
  min-width: 44px;
  text-align: center;
}
</style>
