//! 导出命令：异步执行合成，进度通过 export-progress 事件推给前端。

use std::collections::HashMap;
use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::model::{AssetEntry, LayoutDoc};
use crate::presets::{match_pdf_paper, pdf_paper_names};
use crate::render::exporter::{export_layout, ExportFormat, ExportOptions};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExportProgress {
    done: usize,
    total: usize,
}

#[tauri::command]
pub async fn export_layout_cmd(
    app: AppHandle,
    doc: LayoutDoc,
    assets: Vec<AssetEntry>,
    out_path: String,
    format: String,
    quality: u8,
) -> Result<(), String> {
    let format = match format.as_str() {
        "jpeg" | "jpg" => ExportFormat::Jpeg,
        "png" => ExportFormat::Png,
        "pdf" => ExportFormat::Pdf,
        other => return Err(format!("未知导出格式: {other}")),
    };
    // PDF 仅限标准纸张画布（前端门控可被绕过，后端权威校验）
    if format == ExportFormat::Pdf
        && match_pdf_paper(doc.canvas.width_mm, doc.canvas.height_mm).is_none()
    {
        return Err(format!(
            "当前画布 {}×{}mm 不是标准纸张（支持：{}），无法导出 PDF",
            doc.canvas.width_mm,
            doc.canvas.height_mm,
            pdf_paper_names().join("、")
        ));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let asset_map: HashMap<String, AssetEntry> = assets
            .into_iter()
            .map(|a| (a.asset_id.clone(), a))
            .collect();
        let opts = ExportOptions { format, quality };
        let app = app.clone();
        export_layout(
            &doc,
            &asset_map,
            Path::new(&out_path),
            &opts,
            &move |done, total| {
                let _ = app.emit("export-progress", ExportProgress { done, total });
            },
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("导出任务失败: {e}"))?
}
