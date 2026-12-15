# 公司官网开发配置

## 维护范围

官网内容与本地化、索引与迁移、轨迹预览按[任务规范](SKILLS_SPEC.md)选择本仓技能及对应测试。

- 维护范围为当前在用官网；`pages/废弃/` 中的旧仓库不纳入主动管理或升级。本仓现有历史 URL 兼容行为继续按实际代码维护。
- 当前为 React 18 + TypeScript + Vite，含 SSR 预渲染。不要为了技能示例添加 Next.js API、路由或缓存设施。
- `src/`、`scripts/` 和相关配置是维护入口；`docs/` 主要是构建输出。内容/路由变化修改源文件，再按任务生成；不以手改生成 HTML 作为长期修复。
- 保持实际已翻译内容、正文语言、canonical/hreflang、robots、站点地图和 JSON-LD 一致。没有翻译的正文不伪装成已本地化并开放索引；隐私、条款与支持页保留真实产品依据。
- 保留跨语言路由、迁移重定向、外观设置与服务入口。声明的功能、截图、支持平台和商店链接须有对应产品证据。
- 历史 TimeTrails 页面沿用冻结清单与固定本地目标，保留语言回退、原始 query/hash 和导入指南锚点；不把产品页、指南和法律页合并为通用重定向。

## 维护入口

- 站点编译、测试、预览与部署触发条件见[任务规范](SKILLS_SPEC.md)。在当前工作副本执行。开发时可用 `npm run dev -- --host 127.0.0.1`，选空闲端口并验证实际入口、移动宽度、键盘及受影响的语言。
- [公告契约](ANNOUNCEMENTS.md)说明静态数据源和客户端处理约定。[搜索平台交接](planning/search-discovery.txt)记录站点验证与收录核对流程。核对配置与本地输出不要求操作线上后台。
- [首版站点规划](planning/unified-app-site-architecture.md)和[网址迁移清单](planning/url-migration-checklist.md)保留最初决策与待办。现行产品资料以 [src/content/apps](src/content/apps) 和对应应用为准，路由以[当前路由表](src/app/routes.ts)为准。
