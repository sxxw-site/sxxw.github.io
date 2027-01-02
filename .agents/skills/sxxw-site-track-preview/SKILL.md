---
name: sxxw-site-track-preview
description: 处理 sxxw-site 中 TimeTrails 网页轨迹预览的文件识别、解析、Worker 会话、时间筛选、地图和大文件性能。
---

# 验证本地轨迹预览

从[预览页](../../../src/pages/TimeTrailsGpxPreviewPage.tsx)的内置样例或合成文件复现，按偏差出现的位置检查。

避免过度防御性编程。导入时校验外部文件，渲染层复用解析结果，不重复校验原始字段或用空轨迹掩盖解析失败。

`main` 和 `master` 均保持线性提交历史，不引入合并提交。同步优先快进，分叉时按[提交规则](../../../SKILLS_SPEC.md#检查与交付)仅对本次未推送的提交执行 `rebase`。

- **导入**　[Worker](../../../src/lib/track-import.worker.ts)先看二进制签名及文本内容，再用扩展名回退。沿实际格式查 XML、表格、数据库或 FIT 解析器。保留分段、无效坐标造成的间隔、缺失时间和独立航点。压缩包只处理本地内容。涉及 FIT 打包时核对 [Vite](../../../vite.config.ts) 保留的许可文件与声明。
- **筛选与渲染**　[会话](../../../src/lib/track-import.ts)让完整数据留在 Worker。[预览计算](../../../src/lib/track-preview.ts)按原始数据统计，向界面传递精简的图表和地图数据。快速连续筛选、移动视口和取消时，确认迟到结果不会覆盖当前显示，取消后仍能查询上一版。换文件或卸载后核对释放。
- **地图与隐私**　[地图](../../../src/components/GpxMap.tsx)默认离线显示路线。确认仅开启在线底图后请求当前区域的瓦片，加载失败仍可操作轨迹。测试记录避免包含真实位置或文件内容。

仓根运行 `node --test scripts/gpx*.test.mjs scripts/track-*.test.mjs`，可按改动选择子集。按[站点验证入口](../../../SKILLS_SPEC.md)在浏览器检查导入、取消、缩放与清空。需要量化性能时用 `node --expose-gc scripts/benchmark-track-preview.mjs <测试数据库路径>` 比较同一数据集的耗时和传输量。
