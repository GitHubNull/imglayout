# 拼接模式 Schema（StitchDoc）

> 拼接模式（图片拼接 / 图片转 PDF）的工程文档格式。Rust 侧 `src/backend/src/model_stitch.rs`，
> TS 侧 `src/frontend/src/types/stitch.ts`，两者 serde camelCase 严格一致。
> 与排版模式 `LayoutDoc`（doc/layout-schema.md）完全独立，互不影响。

## 1. 顶层结构

```jsonc
{
  "version": 1,
  "items": [StitchItem],       // 数组顺序 = 拼接顺序 / PDF 页序
  "output": "image" | "pdf",
  "image": ImageConfig,        // 静态拼接参数（output=image 生效）
  "pdf": PdfConfig             // PDF 拼接参数（output=pdf 生效）
}
```

两份配置常驻文档（非 Option）：切换输出类型不丢参数。

## 2. StitchItem

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | string | UUID |
| `assetId` | string | 引用共享资产池（与排版模式同一 `AssetEntry` 表） |
| `rotation` | 0/90/180/270 | 顺时针 90° 步进 |
| `flipH` / `flipV` | bool | 翻转（先翻转后旋转，与排版模式同口径） |
| `crop` | CropNorm \| null | 归一化裁剪窗，作用于 EXIF 方向 → 翻转 → 旋转之后的整图 |
| `rect` | RectPx \| null | 仅 `direction=free`：输出像素坐标系的摆放框 `{x,y,w,h}` |

**有效尺寸** `effective_size` = 登记尺寸（导入时已按 EXIF 换边）→ 90° 旋转换边 → crop 按 `w`/`h` 归一化缩放（≥1px）。

## 3. ImageConfig（静态拼接）

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `direction` | `vertical`/`horizontal`/`grid`/`free` | vertical | 拼接方向 |
| `sizeMode` | `uniform`/`original` | uniform | 仅 vertical/horizontal 生效 |
| `rows`/`cols` | u32 | 1/1 | 仅 grid；超容量图片截断不参与 |
| `border` | Spacing | 0px | 内容外沿到输出边的距离 |
| `gap` | Spacing | 0px | 相邻图片间距 |
| `background` | string | `#FFFFFF` | 背景色 `#RRGGBB` |

`Spacing = { value: number, unit: "px" | "percent" }`。

### 百分比基准（unit=percent 时的换算基数）

- **堆叠（vertical/horizontal）**：`gap` 按**前一张图**在主轴上的尺寸换算；首尾 `border` 按该端图片主轴尺寸、两侧 `border` 按内容区交叉轴尺寸换算。
- **网格（grid）**：横向按单元格宽、纵向按单元格高换算（`gap` 与 `border` 同）。
- **自由（free）**：按各图包围盒宽（横向边框）/ 高（纵向边框）换算。

### 输出尺寸公式

- **uniform 缩放**：垂直/网格所有图按最小宽度等比缩（水平按最小高度），只缩不放；网格先统一再取格。
- **堆叠**：主轴 = Σ图尺寸 + Σgap + 首尾 border；交叉轴 = 最大图尺寸 + 2×border；小图交叉轴居中。
- **网格**：单元格 = 入版各图（uniform 缩放后）有效宽/高的最大值；图在格内 contain 居中；输出 = rows×cols 单元格 + gap + 2×border。
- **自由**：输出 = 各 rect 包围盒 + border，原点平移到边框处。
- **contain**：`scale = min(boxW/imgW, boxH/imgH)`，居中放置（照片永不裁剪、永不拉伸）。

## 4. PdfConfig（PDF 拼接）

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `mode` | `paged`/`template` | paged | 分页=每张图一页；模板=每页 rows×cols 格 |
| `paper` | `a3`/`a4`/`a5` | a4 | 纸张（竖版毫米：A3 297×420 / A4 210×297 / A5 148×210） |
| `landscape` | bool | false | 横版（宽高调换） |
| `marginMm` | f64 | 10 | 页边距（四边相同，≥0） |
| `rows`/`cols` | u32 | 2/2 | 仅 template：每页格数 |
| `quality` | u8 | 95 | 重编码 JPEG 质量（见直通规则） |
| `exportMode` | `merged`/`perPage` | merged | 合并单文件 / 每页单独文件（`前缀-001.pdf`…） |

### 页面几何（pt = mm ÷ 25.4 × 72）

- 内容区 = 纸张 − 2×margin；template 单元格 = 内容区均分（无格间距）。
- 图在格内 contain 居中；PDF 原点在左下角，第 0 行在内容区**顶部**。

### JPEG 直通规则（不重编码）

同时满足时按原字节 DCTDecode 嵌入（零画质损失、零重编码耗时）：

1. item 无旋转/翻转/裁剪；
2. 源文件扩展名为 jpg/jpeg；
3. EXIF Orientation 缺失或 = 1（登记尺寸已是 EXIF 修正后，方向非 1 时原字节嵌入会与摆放纵横比不符）。

其余情况解码变换后按 `quality` 重编码。

## 5. 上限与护栏

| 项 | 值 | 行为 |
|----|----|------|
| 静态输出硬上限 | 400 MP | 后端拒绝并报中文错误 |
| 静态输出确认线 | 150 MP | 前端导出前二次确认 |
| 剪贴板复制上限 | 100 MP | 拒绝并建议改用文件导出 |

## 6. 工程文件（.imgstitch）

纯 JSON：`{ version, doc: StitchDoc, assets: AssetEntry[] }`。只写入工程实际引用的资产子集；
打开时资产**合并**进共享池（不替换），缺图资产标记「缺失」。`version > 1` 拒绝打开。
