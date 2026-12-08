<script setup lang="ts">
// 底部缩略图条：拼接顺序 = 数组顺序；HTML5 拖拽换位，点击选中。
import { ref } from 'vue'
import { useAssetsStore } from '../../stores/assets'
import { useStitchStore } from '../../stores/stitch'

const stitch = useStitchStore()
const assets = useAssetsStore()
const emit = defineEmits<{ preview: [id: string] }>()

const dragId = ref<string | null>(null)
const overId = ref<string | null>(null)

function onDragStart(id: string, e: DragEvent) {
  dragId.value = id
  e.dataTransfer?.setData('text/plain', id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

function onDrop(targetId: string) {
  const from = dragId.value
  if (!from || from === targetId) return
  const to = stitch.doc.items.findIndex((i) => i.id === targetId)
  if (to >= 0) stitch.moveItem(from, to)
  reset()
}

function reset() {
  dragId.value = null
  overId.value = null
}
</script>

<template>
  <div class="thumb-strip">
    <div v-if="stitch.doc.items.length === 0" class="empty">
      <i class="pi pi-images" /> 尚未添加图片，点击左上角「导入照片」
    </div>
    <div
      v-for="(item, idx) in stitch.doc.items"
      :key="item.id"
      class="thumb"
      :class="{ selected: item.id === stitch.selectedId, 'drag-over': item.id === overId }"
      draggable="true"
      @click="stitch.select(item.id)"
      @dblclick="emit('preview', item.id)"
      @dragstart="onDragStart(item.id, $event)"
      @dragover.prevent="overId = item.id"
      @dragleave="overId === item.id && (overId = null)"
      @drop.prevent="onDrop(item.id)"
      @dragend="reset"
    >
      <span class="badge">{{ idx + 1 }}</span>
      <img v-if="assets.thumbUrl(item.assetId)" :src="assets.thumbUrl(item.assetId)!" alt="" />
      <span v-else class="missing">缺失</span>
    </div>
  </div>
</template>

<style scoped>
.thumb-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  overflow-x: auto;
  overflow-y: hidden;
  border-top: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  min-height: 96px;
}
.empty {
  color: var(--p-text-muted-color);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 auto;
}
.thumb {
  position: relative;
  width: 72px;
  height: 72px;
  flex-shrink: 0;
  border: 2px solid var(--p-content-border-color);
  border-radius: 6px;
  overflow: hidden;
  cursor: pointer;
  background: var(--p-content-background);
  display: flex;
  align-items: center;
  justify-content: center;
}
.thumb.selected {
  border-color: var(--p-primary-color);
}
.thumb.drag-over {
  border-color: var(--p-orange-500, #f59e0b);
}
.thumb img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none;
}
.badge {
  position: absolute;
  top: 2px;
  left: 2px;
  min-width: 16px;
  height: 16px;
  line-height: 16px;
  text-align: center;
  font-size: 10px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  z-index: 1;
}
.missing {
  font-size: 11px;
  color: var(--p-text-muted-color);
}
</style>
