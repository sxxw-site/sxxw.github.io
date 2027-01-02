# 树下小屋官网任务规范

从[项目指引](AGENTS.md)进入对应任务。修改正文且改变可索引语言时，同时检查内容和索引策略。

| 任务 | 本仓技能 | 验收依据 |
| --- | --- | --- |
| 产品介绍、下载入口、隐私与支持文档、本地化 | [$sxxw-site-content](.agents/skills/sxxw-site-content/SKILL.md) | 正文与产品事实相符，切换语言后保留正确目标和回退语种 |
| 新路由、预渲染、索引信号、TimeTrails 旧链接 | [$sxxw-site-seo](.agents/skills/sxxw-site-seo/SKILL.md) | 静态 HTML、站点地图和浏览器目标与实际可用内容一致 |
| TimeTrails 浏览器轨迹导入、筛选、地图与性能 | [$sxxw-site-track-preview](.agents/skills/sxxw-site-track-preview/SKILL.md) | 轨迹文件留在本地，统计准确，地图响应最新操作 |

避免过度防御性编程。在入口校验网址参数、导入文件等外部输入。内部信任类型和已验证的结果，保留约定的语言回退与旧链接兼容，不逐层重复检查或为假设场景添加兜底。

## 检查与交付

Git 的 `main` 和 `master` 分支均保持线性提交历史，不引入合并提交。同步时优先快进，分叉时只将本次尚未推送的提交变基到对应远端分支的最新提交上，不改写已共享的历史。

- 按 [package.json](package.json) 使用 Node.js 20 或以上版本。从仓根运行 `npm run typecheck` 和相关 Node 测试。`npm test` 覆盖全部 `scripts/*.test.mjs`。
- 页面、路由或预渲染变更按 [Vite 配置](vite.config.ts) 先保护 `docs/` 中的既有改动，再运行 `npm run build`。该命令清空输出目录、构建客户端和 SSR、执行[预渲染](scripts/prerender.mjs)。检查生成文件差异，用 `npm run preview -- --host 127.0.0.1` 验证实际路由和交互。涉及 SEO 时对本次产物运行 `npm run seo:check`，它会执行两套历史 URL 迁移测试和[产物检查](scripts/check-seo.mjs)。
- `npm run seo:check` 已包含 [Harbor 页面检查](scripts/check-harbor-pages.mjs)。单独复查 FAQ、站内链接、锚点和语言回退时，运行 `npm run check:harbor` 检查现有 `docs/`，或用 `npm run check:harbor -- /path/to/docs` 指定构建目录。验证最新源码时先重新构建。
- [Pages 工作流](.github/workflows/deploy-pages.yml)在推送到 `main` 时自动构建、测试并部署。推送前核对发布授权范围。`npm run seo:submit` 是单独的对外提交。只修改协作文档时检查链接与差异即可。
