//! 拼接模式导出命令：静态图 / PDF（合并或逐页）/ 复制到剪贴板，进度经 stitch-export-progress 事件推送。

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::model::AssetEntry;
use crate::model_stitch::{PdfExportMode, StitchDoc};
use crate::render::stitch::{image as stitch_image, pdf as stitch_pdf, AssetMap};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StitchProgress {
    done: usize,
    total: usize,
}

fn to_asset_map(assets: Vec<AssetEntry>) -> AssetMap {
    assets
        .into_iter()
        .map(|a| (a.asset_id.clone(), a))
        .collect()
}

#[tauri::command]
pub async fn stitch_export_image_cmd(
    app: AppHandle,
    doc: StitchDoc,
    assets: Vec<AssetEntry>,
    out_path: String,
    format: String,
    quality: u8,
) -> Result<(), String> {
    if format != "jpeg" && format != "jpg" && format != "png" {
        return Err(format!("未知导出格式: {format}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let asset_map = to_asset_map(assets);
        let app = app.clone();
        stitch_image::write_static(
            &doc,
            &asset_map,
            std::path::Path::new(&out_path),
            &format,
            quality,
            &move |done, total| {
                let _ = app.emit("stitch-export-progress", StitchProgress { done, total });
            },
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("导出任务失败: {e}"))?
}

/// PDF 导出：merged 用 out_path 写单文件；perPage 用 out_dir + prefix 逐页写 `-001.pdf`。
/// 返回实际写出的文件路径列表。
#[tauri::command]
pub async fn stitch_export_pdf_cmd(
    app: AppHandle,
    doc: StitchDoc,
    assets: Vec<AssetEntry>,
    out_path: Option<String>,
    out_dir: Option<String>,
    prefix: Option<String>,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let asset_map = to_asset_map(assets);
        let app = app.clone();
        let pages = stitch_pdf::render_pdf_pages(&doc, &asset_map, &move |done, total| {
            let _ = app.emit("stitch-export-progress", StitchProgress { done, total });
        })
        .map_err(|e| e.to_string())?;
        match doc.pdf.export_mode {
            PdfExportMode::Merged => {
                let path = out_path.ok_or("缺少输出文件路径")?;
                stitch_pdf::write_pages(&pages, std::path::Path::new(&path))
                    .map_err(|e| e.to_string())?;
                Ok(vec![path])
            }
            PdfExportMode::PerPage => {
                let dir = out_dir.ok_or("缺少输出目录")?;
                let prefix = prefix
                    .filter(|p| !p.trim().is_empty())
                    .unwrap_or("拼接".into());
                let mut written = Vec::with_capacity(pages.len());
                for (i, page) in pages.iter().enumerate() {
                    let path =
                        std::path::Path::new(&dir).join(format!("{prefix}-{:03}.pdf", i + 1));
                    stitch_pdf::write_pages(std::slice::from_ref(page), &path)
                        .map_err(|e| e.to_string())?;
                    written.push(path.to_string_lossy().to_string());
                }
                Ok(written)
            }
        }
    })
    .await
    .map_err(|e| format!("导出任务失败: {e}"))?
}

/// 剪贴板复制的像素上限：超大图写剪贴板会拖垮桌面环境。
pub const MAX_CLIPBOARD_PIXELS: u64 = 100_000_000;

/// 复制静态拼接结果到系统剪贴板（仅静态图；PDF 请走文件导出）。
#[tauri::command]
pub async fn stitch_copy_image_cmd(
    app: AppHandle,
    doc: StitchDoc,
    assets: Vec<AssetEntry>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let asset_map = to_asset_map(assets);
        let (w, h, _) = stitch_image::plan_static(&doc, &asset_map).map_err(|e| e.to_string())?;
        if w as u64 * h as u64 > MAX_CLIPBOARD_PIXELS {
            return Err(format!(
                "输出 {w}×{h} 像素过大，无法复制到剪贴板，请改用「导出」保存文件"
            ));
        }
        let canvas =
            stitch_image::render_static(&doc, &asset_map, &|_, _| {}).map_err(|e| e.to_string())?;
        let rgba = image::DynamicImage::ImageRgb8(canvas).to_rgba8();
        let (cw, ch) = (rgba.width(), rgba.height());
        let img = tauri::image::Image::new_owned(rgba.into_raw(), cw, ch);
        app.clipboard()
            .write_image(&img)
            .map_err(|e| format!("写入剪贴板失败: {e}"))
    })
    .await
    .map_err(|e| format!("复制任务失败: {e}"))?
}
