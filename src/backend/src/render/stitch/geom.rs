//! 拼接几何：输出尺寸/摆放/分页分块纯函数（唯一事实来源，公式文字见 doc/spec/stitch-schema.md）。
//! 前端 lib/stitch/geom.ts 是本模块的镜像，数值用例双端逐字相同。

use crate::model_stitch::{
    ImageConfig, SizeMode, Spacing, SpacingUnit, StitchDirection, StitchItem,
};

/// 一张图在输出中的摆放（像素，x/y 可为负——自由布局平移前）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PlacedItem {
    pub index: usize,
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

/// 有效像素尺寸：登记尺寸（已含 EXIF 换边）→ 90° 旋转换边 → crop 归一化缩放。
pub fn effective_size(asset_w: u32, asset_h: u32, item: &StitchItem) -> (u32, u32) {
    let (w, h) = if item.rotation % 180 == 90 {
        (asset_h, asset_w)
    } else {
        (asset_w, asset_h)
    };
    match &item.crop {
        Some(c) => (
            (w as f64 * c.w).round().max(1.0) as u32,
            (h as f64 * c.h).round().max(1.0) as u32,
        ),
        None => (w, h),
    }
}

/// 间距/边框换算为 px；base 为百分比基准（语义见 schema 文档）。
pub fn resolve_spacing(sp: &Spacing, base_px: f64) -> f64 {
    match sp.unit {
        SpacingUnit::Px => sp.value,
        SpacingUnit::Percent => sp.value / 100.0 * base_px,
    }
}

fn scaled_sizes(cfg: &ImageConfig, sizes: &[(u32, u32)]) -> Vec<(u32, u32)> {
    match cfg.size_mode {
        SizeMode::Original => sizes.to_vec(),
        SizeMode::Uniform => {
            // 统一尺寸：垂直/网格按最小宽、水平按最小高缩（不放大损画质）；free 不缩放
            match cfg.direction {
                StitchDirection::Vertical | StitchDirection::Grid => {
                    let uni = sizes.iter().map(|s| s.0).min().unwrap_or(1).max(1);
                    sizes
                        .iter()
                        .map(|&(w, h)| {
                            (
                                uni,
                                (h as f64 * uni as f64 / w.max(1) as f64).round().max(1.0) as u32,
                            )
                        })
                        .collect()
                }
                StitchDirection::Horizontal => {
                    let uni = sizes.iter().map(|s| s.1).min().unwrap_or(1).max(1);
                    sizes
                        .iter()
                        .map(|&(w, h)| {
                            (
                                (w as f64 * uni as f64 / h.max(1) as f64).round().max(1.0) as u32,
                                uni,
                            )
                        })
                        .collect()
                }
                _ => sizes.to_vec(),
            }
        }
    }
}

/// 静态拼接布局：返回 (输出宽, 输出高, 各图摆放)。sizes = 各 item 的有效尺寸。
pub fn layout_static(cfg: &ImageConfig, sizes: &[(u32, u32)]) -> (u32, u32, Vec<PlacedItem>) {
    if sizes.is_empty() {
        return (0, 0, Vec::new());
    }
    match cfg.direction {
        StitchDirection::Vertical => layout_stack(cfg, sizes, true),
        StitchDirection::Horizontal => layout_stack(cfg, sizes, false),
        StitchDirection::Grid => layout_grid_px(cfg, sizes),
        StitchDirection::Free => (0, 0, Vec::new()), // 自由布局走 layout_free
    }
}

/// 自由布局：按 item.rect 摆放，输出 = 包围盒 + 外边框（原点平移到边框处）。
pub fn layout_free(cfg: &ImageConfig, items: &[StitchItem]) -> (u32, u32, Vec<PlacedItem>) {
    let rects: Vec<(usize, &crate::model_stitch::RectPx)> = items
        .iter()
        .enumerate()
        .filter_map(|(i, it)| it.rect.as_ref().map(|r| (i, r)))
        .collect();
    if rects.is_empty() {
        return (0, 0, Vec::new());
    }
    let min_x = rects.iter().map(|(_, r)| r.x).min().unwrap();
    let min_y = rects.iter().map(|(_, r)| r.y).min().unwrap();
    let max_x = rects.iter().map(|(_, r)| r.x + r.w as i32).max().unwrap();
    let max_y = rects.iter().map(|(_, r)| r.y + r.h as i32).max().unwrap();
    let bw = (max_x - min_x).max(1) as u32;
    let bh = (max_y - min_y).max(1) as u32;
    let bl = resolve_spacing(&cfg.border, bw as f64).round() as i32;
    let bt = resolve_spacing(&cfg.border, bh as f64).round() as i32;
    let placed = rects
        .iter()
        .map(|(i, r)| PlacedItem {
            index: *i,
            x: r.x - min_x + bl,
            y: r.y - min_y + bt,
            w: r.w,
            h: r.h,
        })
        .collect();
    (
        (bw as i32 + 2 * bl).max(1) as u32,
        (bh as i32 + 2 * bt).max(1) as u32,
        placed,
    )
}

/// 垂直/水平堆叠（vertical=true 为垂直）。
fn layout_stack(
    cfg: &ImageConfig,
    sizes: &[(u32, u32)],
    vertical: bool,
) -> (u32, u32, Vec<PlacedItem>) {
    let dims = scaled_sizes(cfg, sizes);
    // 主轴 = 堆叠方向（垂直为高），交叉轴 = 另一轴
    let main: Vec<u32> = dims
        .iter()
        .map(|d| if vertical { d.1 } else { d.0 })
        .collect();
    let cross: Vec<u32> = dims
        .iter()
        .map(|d| if vertical { d.0 } else { d.1 })
        .collect();
    let content_cross = cross.iter().copied().max().unwrap_or(1) as f64;
    // 边框：交叉轴两侧 × 内容区交叉尺寸；主轴首尾 × 首/末图主轴尺寸
    let b_cross = resolve_spacing(&cfg.border, content_cross).round() as i32;
    let b_first = resolve_spacing(&cfg.border, main[0] as f64).round() as u32;
    let b_last = resolve_spacing(&cfg.border, *main.last().unwrap() as f64).round() as u32;
    let mut pos: Vec<u32> = Vec::with_capacity(main.len());
    let mut cursor = b_first;
    for (i, m) in main.iter().enumerate() {
        pos.push(cursor);
        cursor += m;
        if i + 1 < main.len() {
            cursor += resolve_spacing(&cfg.gap, *m as f64).round() as u32;
        }
    }
    let content_main = cursor;
    let placed = dims
        .iter()
        .enumerate()
        .map(|(i, _)| {
            let off = b_cross + (content_cross as i32 - cross[i] as i32) / 2;
            let (x, y) = if vertical {
                (off, pos[i] as i32)
            } else {
                (pos[i] as i32, off)
            };
            let (w, h) = if vertical {
                (cross[i], main[i])
            } else {
                (main[i], cross[i])
            };
            PlacedItem {
                index: i,
                x,
                y,
                w,
                h,
            }
        })
        .collect();
    let (out_w, out_h) = if vertical {
        (
            2 * b_cross + content_cross as i32,
            (b_first + content_main + b_last) as i32,
        )
    } else {
        (
            (b_first + content_main + b_last) as i32,
            2 * b_cross + content_cross as i32,
        )
    };
    (out_w.max(1) as u32, out_h.max(1) as u32, placed)
}

/// 行×列网格（px 域）：单元格 = 入版各图有效宽/高的最大值，格内 contain 居中，超容量截断。
/// uniform 尺寸模式先按最小宽统一各图（不放大），original 用原始有效尺寸。
fn layout_grid_px(cfg: &ImageConfig, sizes: &[(u32, u32)]) -> (u32, u32, Vec<PlacedItem>) {
    let cols = cfg.cols.max(1) as usize;
    let rows = cfg.rows.max(1) as usize;
    let capacity = rows * cols;
    let dims = scaled_sizes(cfg, sizes);
    let cell_w = dims.iter().take(capacity).map(|s| s.0).max().unwrap_or(1);
    let cell_h = dims.iter().take(capacity).map(|s| s.1).max().unwrap_or(1);
    let gx = resolve_spacing(&cfg.gap, cell_w as f64).round() as u32;
    let gy = resolve_spacing(&cfg.gap, cell_h as f64).round() as u32;
    let content_w = cols as u32 * cell_w + (cols as u32 - 1) * gx;
    let content_h = rows as u32 * cell_h + (rows as u32 - 1) * gy;
    let bx = resolve_spacing(&cfg.border, cell_w as f64).round() as u32;
    let by = resolve_spacing(&cfg.border, cell_h as f64).round() as u32;
    let placed = dims
        .iter()
        .enumerate()
        .take(capacity)
        .map(|(i, &(w, h))| {
            let col = (i % cols) as u32;
            let row = (i / cols) as u32;
            let cell_x = bx + col * (cell_w + gx);
            let cell_y = by + row * (cell_h + gy);
            let (cw, ch, ox, oy) = contain_rect(w, h, cell_w as f64, cell_h as f64);
            PlacedItem {
                index: i,
                x: (cell_x + ox.round() as u32) as i32,
                y: (cell_y + oy.round() as u32) as i32,
                w: cw.round().max(1.0) as u32,
                h: ch.round().max(1.0) as u32,
            }
        })
        .collect();
    (content_w + 2 * bx, content_h + 2 * by, placed)
}

/// contain：图进 box 区域居中，返回 (缩放后宽, 高, x 偏移, y 偏移)（与 box 同单位）。
pub fn contain_rect(img_w: u32, img_h: u32, box_w: f64, box_h: f64) -> (f64, f64, f64, f64) {
    let iw = img_w.max(1) as f64;
    let ih = img_h.max(1) as f64;
    let scale = (box_w / iw).min(box_h / ih);
    let w = iw * scale;
    let h = ih * scale;
    ((w), (h), (box_w - w) / 2.0, (box_h - h) / 2.0)
}

/// 模板拼接分块：items 按 rows×cols 切块，每块一页。
pub fn template_pages(count: usize, rows: u32, cols: u32) -> Vec<Vec<usize>> {
    let cap = (rows.max(1) * cols.max(1)) as usize;
    (0..count)
        .collect::<Vec<_>>()
        .chunks(cap)
        .map(|c| c.to_vec())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::CropNorm;
    use crate::model_stitch::{RectPx, StitchItem};

    fn cfg(direction: StitchDirection, mode: SizeMode) -> ImageConfig {
        ImageConfig {
            direction,
            size_mode: mode,
            rows: 2,
            cols: 2,
            border: Spacing {
                value: 0.0,
                unit: SpacingUnit::Px,
            },
            gap: Spacing {
                value: 0.0,
                unit: SpacingUnit::Px,
            },
            background: "#FFFFFF".to_string(),
        }
    }

    fn item() -> StitchItem {
        StitchItem {
            id: "i".to_string(),
            asset_id: "a".to_string(),
            rotation: 0,
            flip_h: false,
            flip_v: false,
            crop: None,
            rect: None,
        }
    }

    // ↓ 数值用例与前端 lib/stitch/geom.spec.ts 逐字相同，改动必须双端同步

    #[test]
    fn vertical_uniform_scales_to_min_width() {
        let c = cfg(StitchDirection::Vertical, SizeMode::Uniform);
        let (w, h, placed) = layout_static(&c, &[(400, 300), (200, 400)]);
        assert_eq!((w, h), (200, 550));
        assert_eq!(
            placed[0],
            PlacedItem {
                index: 0,
                x: 0,
                y: 0,
                w: 200,
                h: 150
            }
        );
        assert_eq!(
            placed[1],
            PlacedItem {
                index: 1,
                x: 0,
                y: 150,
                w: 200,
                h: 400
            }
        );
    }

    #[test]
    fn vertical_original_centers_in_max_width() {
        let mut c = cfg(StitchDirection::Vertical, SizeMode::Original);
        c.gap = Spacing {
            value: 10.0,
            unit: SpacingUnit::Px,
        };
        let (w, h, placed) = layout_static(&c, &[(400, 300), (200, 400)]);
        assert_eq!((w, h), (400, 710));
        assert_eq!(placed[1].x, 100);
        assert_eq!(placed[1].y, 310);
    }

    #[test]
    fn horizontal_uniform_scales_to_min_height() {
        let c = cfg(StitchDirection::Horizontal, SizeMode::Uniform);
        let (w, h, placed) = layout_static(&c, &[(400, 300), (200, 600)]);
        assert_eq!((w, h), (500, 300));
        assert_eq!(
            placed[1],
            PlacedItem {
                index: 1,
                x: 400,
                y: 0,
                w: 100,
                h: 300
            }
        );
    }

    #[test]
    fn gap_percent_uses_previous_image_height() {
        let mut c = cfg(StitchDirection::Vertical, SizeMode::Original);
        c.gap = Spacing {
            value: 10.0,
            unit: SpacingUnit::Percent,
        };
        let (_, h, placed) = layout_static(&c, &[(400, 300), (200, 400)]);
        assert_eq!(placed[1].y, 330);
        assert_eq!(h, 730);
    }

    #[test]
    fn grid_uniform_scales_to_min_width() {
        let c = cfg(StitchDirection::Grid, SizeMode::Uniform);
        let (_, h, placed) = layout_static(&c, &[(400, 300), (200, 400)]);
        // 统一宽 200 → 尺寸 (200,150)/(200,400)，格 200×400，输出 400×800
        let (w2, _, _) = layout_static(&c, &[(400, 300), (200, 400)]);
        assert_eq!((w2, h), (400, 800));
        assert_eq!(
            placed[0],
            PlacedItem {
                index: 0,
                x: 0,
                y: 125,
                w: 200,
                h: 150
            }
        );
        assert_eq!(
            placed[1],
            PlacedItem {
                index: 1,
                x: 200,
                y: 0,
                w: 200,
                h: 400
            }
        );
    }

    #[test]
    fn grid_contains_and_truncates() {
        let c = cfg(StitchDirection::Grid, SizeMode::Original);
        let sizes = [(400, 300), (200, 400), (100, 100), (50, 50), (999, 999)];
        let (w, h, placed) = layout_static(&c, &sizes);
        assert_eq!((w, h), (800, 800));
        assert_eq!(placed.len(), 4, "2×2 容量 4，第 5 张截断");
        assert_eq!(
            placed[0],
            PlacedItem {
                index: 0,
                x: 0,
                y: 50,
                w: 400,
                h: 300
            }
        );
        assert_eq!(
            placed[1],
            PlacedItem {
                index: 1,
                x: 500,
                y: 0,
                w: 200,
                h: 400
            }
        );
    }

    #[test]
    fn free_uses_bounding_box_with_border() {
        let mut c = cfg(StitchDirection::Free, SizeMode::Original);
        c.border = Spacing {
            value: 10.0,
            unit: SpacingUnit::Px,
        };
        let mut a = item();
        a.rect = Some(RectPx {
            x: 100,
            y: 100,
            w: 200,
            h: 100,
        });
        let mut b = item();
        b.rect = Some(RectPx {
            x: 400,
            y: 300,
            w: 100,
            h: 100,
        });
        let (w, h, placed) = layout_free(&c, &[a, b]);
        assert_eq!((w, h), (420, 320));
        assert_eq!(
            placed[0],
            PlacedItem {
                index: 0,
                x: 10,
                y: 10,
                w: 200,
                h: 100
            }
        );
        assert_eq!(
            placed[1],
            PlacedItem {
                index: 1,
                x: 310,
                y: 210,
                w: 100,
                h: 100
            }
        );
    }

    #[test]
    fn effective_size_swaps_on_90_and_scales_crop() {
        let mut it = item();
        it.rotation = 90;
        assert_eq!(effective_size(4000, 3000, &it), (3000, 4000));
        it.rotation = 0;
        it.crop = Some(CropNorm {
            x: 0.0,
            y: 0.0,
            w: 0.5,
            h: 0.25,
        });
        assert_eq!(effective_size(4000, 3000, &it), (2000, 750));
    }

    #[test]
    fn template_pages_chunks() {
        assert_eq!(
            template_pages(7, 2, 2),
            vec![vec![0, 1, 2, 3], vec![4, 5, 6]]
        );
        assert_eq!(template_pages(3, 1, 1), vec![vec![0], vec![1], vec![2]]);
    }

    #[test]
    fn contain_rect_centers() {
        let (w, h, x, y) = contain_rect(400, 300, 200.0, 200.0);
        assert_eq!((w, h), (200.0, 150.0));
        assert_eq!((x, y), (0.0, 25.0));
    }
}
