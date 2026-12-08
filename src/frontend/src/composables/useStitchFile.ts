// 拼接工程文件操作：保存 / 另存为 / 打开（.imgstitch 纯 JSON）。
// 与排版模式 useProjectFile 同模式；资产池两模式共享，打开时合并而非替换，
// 避免清空排版模式正在使用的照片。
import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { ref } from 'vue'
import { useAssetsStore } from '../stores/assets'
import { useStitchStore } from '../stores/stitch'
import type { AssetEntry } from '../types/layout'
import type { StitchDoc } from '../types/stitch'

interface StitchProjectPayload {
  doc: StitchDoc
  assets: AssetEntry[]
  missingAssetIds?: string[]
}

/** 当前拼接工程文件路径；null = 从未保存 */
export const currentStitchPath = ref<string | null>(null)

export function useStitchFile() {
  const stitch = useStitchStore()
  const assets = useAssetsStore()

  async function saveProject() {
    if (!currentStitchPath.value) {
      await saveProjectAs()
      return
    }
    if (await writeTo(currentStitchPath.value)) stitch.markClean()
  }

  async function saveProjectAs() {
    const path = await save({
      defaultPath: '未命名.imgstitch',
      filters: [{ name: 'imgLayout 拼接工程', extensions: ['imgstitch'] }],
    })
    if (!path) return
    if (await writeTo(path)) {
      currentStitchPath.value = path
      stitch.markClean()
    }
  }

  /** @returns true=已保存；false=用户取消或失败已提示 */
  async function writeTo(path: string): Promise<boolean> {
    // 只写拼接工程实际引用的资产子集，不把排版模式导入的照片全带进去
    const used = new Set(stitch.doc.items.map((i) => i.assetId))
    const referenced = assets.asList().filter((a) => used.has(a.assetId))
    try {
      await invoke('save_stitch_project', { path, doc: stitch.doc, assets: referenced })
      return true
    } catch (err) {
      window.alert(`保存失败：${err}`)
      return false
    }
  }

  async function openProject() {
    if (
      stitch.dirty &&
      !window.confirm('当前拼接工程有未保存的修改，打开其他工程将丢弃这些修改。是否继续？')
    ) {
      return
    }
    const path = await open({
      filters: [{ name: 'imgLayout 拼接工程', extensions: ['imgstitch'] }],
    })
    if (typeof path !== 'string') return
    let file: StitchProjectPayload
    try {
      file = await invoke<StitchProjectPayload>('load_stitch_project', { path })
    } catch (err) {
      window.alert(`打开拼接工程失败：${err}`)
      return
    }
    // 合并进共享资产池（不 replaceAll，保留排版模式已导入的照片）
    assets.addAll(file.assets)
    stitch.replaceDoc(file.doc)
    currentStitchPath.value = path
    if (file.missingAssetIds?.length) {
      window.alert(`工程中有 ${file.missingAssetIds.length} 张照片的图像数据缺失，对应图片显示「缺失」。`)
    }
  }

  return { saveProject, saveProjectAs, openProject }
}
