---
name: sxxw-site-seo
description: 维护 sxxw-site 官网路由和 SSR 预渲染，排查 canonical、hreflang、站点地图、结构化数据或 TimeTrails 旧网址迁移。
---

# 从逻辑路由验证到生成页面

避免过度防御性编程。沿用已定义的路由和历史映射，不为假设的旧网址添加通用跳转。

`main` 和 `master` 均保持线性提交历史，不引入合并提交。同步优先快进，分叉时按[提交规则](../../../SKILLS_SPEC.md#检查与交付)仅对本次未推送的提交执行 `rebase`。

- **新增或修改路由**　核对[路由表](../../../src/app/routes.ts)、[页面分派](../../../src/App.tsx)、[多语言元数据](../../../src/app/meta.ts)和[服务端入口](../../../src/entry-server.tsx)。比对浏览器加载前后的标题、摘要、正文语言及真实链接。
- **索引语言**　针对一个已翻译页面和一个回退入口，对照 [indexingPolicy](../../../scripts/seo-policy.mjs) 与 [hreflangAlternates](../../../scripts/hreflang.mjs)。逐项核对 canonical、robots、互链、站点地图收录、Open Graph 和 JSON-LD。各产品的法律页策略不同，勿把界面字典覆盖率当作正文译文覆盖率。
- **站点地图日期**　[历史脚本](../../../scripts/seo-history.mjs)从 Git HEAD 读取上次内容指纹。核实正文或结构化数据变化是否解释了日期变化，避免仅因静态资源散列变化刷新所有日期。
- **历史链接**　以[冻结清单](../../../scripts/legacy-timetrails-manifest.json)为准。分别检查[产品页](../../../scripts/legacy-timetrails.mjs)和[导入指南](../../../scripts/legacy-timetrails-guides.mjs)的固定站内目标、语言回退与原始 query/hash。指南仅在原网址无锚点时补 `#data-import`。检查脚本跳转与无脚本入口。

按[构建顺序](../../../SKILLS_SPEC.md)重新生成后运行 `npm run seo:check`，检查受影响的 `docs/…/index.html`、`docs/sitemap.xml` 和实际跳转。策略或历史变化另跑 `node --test scripts/seo-history.test.mjs scripts/hreflang.test.mjs scripts/open-graph.test.mjs`，或用 `npm test` 覆盖。
