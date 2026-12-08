# 架构设计

## 1. 技术栈

| 层 | 选型 |
|----|------|
| 桌面壳 / 后端 | Tauri 2 + Rust（crate 在 `src/backend`） |
| 前端 | Vue 3 `<script setup>` + TypeScript + Vite + pnpm（`src/frontend`） |
| UI 组件 | PrimeVue 4 + @primeuix/themes（Aura 预设），原生 CSS 变量，不引入 Tailwind |
| 状态 | Pinia + composables |
| 测试 | Vitest（前端）+ cargo test（Rust，含 fixtures 集成测试） |

## 2. 目录布局

```
doc/         本文档与规格（PRD / 架构 / 布局 schema / 打印尺寸）
src/frontend Vue3+Vite 前端
src/backend  Tauri 2 Rust crate
script/      dev / build / check（零告警门禁）/ test / build-windows.bat + .ps1（Windows 双击一键打包 NSIS，bat 为纯 ASCII 启动器）
test/        fixtures（纯色/渐变样本图、布局样例 JSON）、e2e 断言
tmp/         临时产物（gitignore）
```

## 3. 数据流

```
前端编辑器（逻辑坐标一律毫米）
  ├─ 实时预览：离屏 Canvas，用 ≤2000px 缩略图按同一布局算法渲染
  └─ 导出：LayoutDoc JSON ──invoke──▶ Rust 合成引擎（唯一真源）
Rust 导出管线：
  排版计算 → 解码原图 → EXIF 方向修正 → 翻转/旋转 → 色彩调整
  → 归一化裁剪 → Lanczos 重采样到目标格 → 合成（圆角/描边/出血/背景）
  → JPEG/PNG 编码 + 进度事件
```

**一致性策略**：布局算法 Rust 为唯一真源；前端 TypeScript 镜像实现用于预览，两侧跑同一组 fixtures 用例对拍，保证坐标一致。渲染细节（圆角抗锯齿、任意角旋转的双线性重采样等）预览近似、导出为准。

## 4. 双模式

应用分**排版**（相框画布，EditorView）与**拼接**（图片拼接 / 图片转 PDF，StitchView）两个相互独立的模式：
顶栏 ModeSwitch 切换，`settings.appMode` 持久化，App.vue 以 `v-if` 挂载其一。两模式共享资产池
（assets store）与主题设置；文档模型、store、撤销栈、工程文件（.imglayout / .imgstitch）完全独立。

## 5. 前端模块

- `views/EditorView.vue` — 排版模式主视图（顶栏工具栏 + 画布 + 侧栏面板）
- `views/StitchView.vue` — 拼接模式主视图（舞台 + 参数面板 + 缩略图条）
- `components/canvas/CanvasStage.vue` — 画布渲染与交互调度
- `components/canvas/InteractionController.ts` — 交互状态机：选中/拖动/手柄缩放/旋转/平移/缩放手势
- `components/stitch/` — 拼接舞台（StitchStage + drawStitch 纯函数绘制）、缩略图条（DnD 排序）、
  参数面板（静态图 / PDF / 模板格数选择）、裁剪与大图对话框、导出弹窗
- `components/panels/` — 输出规格面板 / 网格参数 / 瀑布流参数 / 单张编辑面板 / 图层面板
- `composables/useCanvasView.ts` — 排版视口 transform（scale + offset，屏幕⇄毫米换算）
- `composables/useStitchView.ts` — 拼接视口 transform（屏幕⇄输出像素换算）
- `lib/layout/grid.ts`、`masonry.ts` — TS 镜像布局算法
- `lib/stitch/geom.ts` — 拼接几何 TS 镜像（与 Rust 同数值用例对拍）
- `stores/` — Pinia：assets（导入照片，双模式共享）、project（排版）、stitch（拼接）、settings

## 6. 后端模块（src/backend/src/）

- `commands/` — Tauri command 层：`import_assets`、`export_layout`、项目/拼接工程存取、
  拼接导出（静态图 / PDF / 剪贴板复制）；导出进度用 emit 事件
- `layout/` — 纯函数排版算法（无 IO）：`grid.rs`、`masonry.rs`、`free.rs`（rect 由前端给定，负责吸附与边界钳制）
- `render/` — `exporter.rs` 排版导出管线、`pdf.rs` PDF 写入（pdf-writer，DCT 直通）、
  `ops.rs` 旋转/翻转/色彩、`compose.rs` 合成/圆角/描边/出血、
  `stitch/`（`geom.rs` 拼接几何、`image.rs` 静态合成、`pdf.rs` 多页 PDF——不建整页位图，内存峰值=单张解码图）
- `presets.rs` — 打印尺寸预设表（唯一出处，毫米值见 doc/spec/print-sizes.md；含 PDF 纸张门控）
- `model.rs` / `model_stitch.rs` — LayoutDoc / StitchDoc 数据模型（serde）

## 7. 关键决策

| 决策 | 理由 |
|------|------|
| 逻辑坐标用毫米不用像素 | 打印是物理尺寸业务；DPI 只在导出时换算 px = mm/25.4×dpi |
| 预览用缩略图、导出读原图 | 32 寸 @300DPI 输出约 7200×9600，预览渲染全图不现实 |
| EXIF 方向在 Rust 手动修正 | `image` crate 不自动应用方向，手机竖拍照会横过来 |
| 导出串行逐张合成 | 控制内存峰值（大图 RGBA 缓冲 100MB 级），进度按张数回报 |
| 出血外扩画布 | 冲印裁切误差兜底，背景色延展到出血区 |
| 排版/拼接双模式相互独立 | 相框画布与图片拼接/转 PDF 是两类心智模型；独立文档/store/工程文件，共享资产池，后续各自演进互不牵扯 |
| 拼接 PDF 不建整页位图 | 每页 = 图像 XObject 按矩阵摆放，未变换 JPEG 原字节直通；内存峰值 = 单张解码图 |
