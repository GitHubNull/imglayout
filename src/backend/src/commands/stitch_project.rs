//! 拼接工程保存/加载：StitchDoc + 资源登记表序列化为单个 JSON 文件（.imgstitch）。
//! 与排版模式 project.rs 同模式；assets 只写拼接工程实际引用的子集。

use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::commands::assets::ensure_thumbnail;
use crate::model::AssetEntry;
use crate::model_stitch::StitchDoc;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchProjectFile {
    pub version: u32,
    pub doc: StitchDoc,
    pub assets: Vec<AssetEntry>,
    /// 加载时可能出现的缺失 asset id（保存恒为空）
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub missing_asset_ids: Vec<String>,
}

#[tauri::command]
pub async fn save_stitch_project(
    path: String,
    doc: StitchDoc,
    assets: Vec<AssetEntry>,
) -> Result<(), String> {
    let file = StitchProjectFile {
        version: 1,
        doc,
        assets,
        missing_asset_ids: Vec::new(),
    };
    let json =
        serde_json::to_string_pretty(&file).map_err(|e| format!("拼接工程序列化失败: {e}"))?;
    fs::write(Path::new(&path), json).map_err(|e| format!("拼接工程写入失败 {path}: {e}"))
}

#[tauri::command]
pub async fn load_stitch_project(
    app: AppHandle,
    path: String,
) -> Result<StitchProjectFile, String> {
    let json = fs::read_to_string(Path::new(&path))
        .map_err(|e| format!("拼接工程读取失败 {path}: {e}"))?;
    let mut file: StitchProjectFile =
        serde_json::from_str(&json).map_err(|e| format!("拼接工程解析失败: {e}"))?;
    if file.doc.version > 1 {
        return Err(format!(
            "拼接工程文件版本过新（v{}），请升级应用后再打开",
            file.doc.version
        ));
    }
    // 单张原图缺失不阻塞整个工程：标记缺失继续（与排版项目同口径）
    let mut missing = Vec::new();
    for asset in &mut file.assets {
        if ensure_thumbnail(&app, asset).is_err() {
            missing.push(asset.asset_id.clone());
            asset.thumb_path = String::new();
        }
    }
    file.missing_asset_ids = missing;
    Ok(file)
}
