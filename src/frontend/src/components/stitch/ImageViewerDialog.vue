<script setup lang="ts">
// 单图大图查看：显示变换（旋转/翻转）与裁剪后的效果。
import { computed, ref, watch } from 'vue'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'
import { transformedCanvas } from './drawStitch'

const props = defineProps<{ itemId: string | null }>()
const visible = defineModel<boolean>({ required: true })

const stitch = useStitchStore()
const assets = useAssetsStore()
const canvasEl = ref<HTMLCanvasElement | null>(null)

const MAX_W = 880
const MAX_H = 560

const canvasSize = computed(() => {
  const it = stitch.doc.items.find((i) => i.id === props.itemId)
  const img = it ? assets.image(it.assetId) : null
  if (!it || !img || !img.complete || img.naturalWidth === 0) return { w: 320, h: 200 }
  const src = transformedCanvas(it, img)
  const c = it.crop
  const sw = c ? src.width * c.w : src.width
  const sh = c ? src.height * c.h : src.height
  const s = Math.min(MAX_W / sw, MAX_H / sh, 1)
  return { w: Math.max(1, Math.round(sw * s)), h: Math.max(1, Math.round(sh * s)) }
})

watch([visible, canvasSize], () => {
  if (!visible.value) return
  requestAnimationFrame(() => {
    const it = stitch.doc.items.find((i) => i.id === props.itemId)
    const img = it ? assets.image(it.assetId) : null
    const ctx = canvasEl.value?.getContext('2d')
    if (!it || !img || !ctx) return
    const src = transformedCanvas(it, img)
    const c = it.crop
    const sx = c ? c.x * src.width : 0
    const sy = c ? c.y * src.height : 0
    const sw = c ? c.w * src.width : src.width
    const sh = c ? c.h * src.height : src.height
    ctx.clearRect(0, 0, canvasSize.value.w, canvasSize.value.h)
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, canvasSize.value.w, canvasSize.value.h)
  })
})
</script>

<template>
  <Dialog v-model:visible="visible" header="查看图片" :modal="true">
    <canvas ref="canvasEl" :width="canvasSize.w" :height="canvasSize.h" class="viewer" />
  </Dialog>
</template>

<style scoped>
.viewer {
  display: block;
  margin: 0 auto;
  max-width: 100%;
}
</style>
