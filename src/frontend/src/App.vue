<script setup lang="ts">
import { onBeforeUnmount, onMounted, watchEffect } from 'vue'
import EditorView from './views/EditorView.vue'
import StitchView from './views/StitchView.vue'
import { useSettingsStore } from './stores/settings'

const settings = useSettingsStore()
watchEffect(() => {
  document.documentElement.classList.toggle('app-dark', settings.theme === 'dark')
})

// 设置持久化挂 App 层：两个模式视图随 appMode 切换卸载，订阅须常驻
let unsubscribe: (() => void) | null = null
onMounted(() => {
  unsubscribe = settings.$subscribe(() => settings.persist())
})
onBeforeUnmount(() => {
  unsubscribe?.()
})
</script>

<template>
  <EditorView v-if="settings.appMode === 'layout'" />
  <StitchView v-else />
</template>
