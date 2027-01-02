---
name: sxxw-site-content
description: 修改树下小屋官网的应用介绍、商店与下载链接、支持和隐私文档，处理产品页语言切换、地区代码或文案回退问题。
---

# 维护产品事实和语言回退

避免过度防御性编程。复用产品已有的语言匹配和回退规则，不在各页面重复判断或另设默认语言。

`main` 和 `master` 均保持线性提交历史，不引入合并提交。同步优先快进，分叉时按[提交规则](../../../SKILLS_SPEC.md#检查与交付)仅对本次未推送的提交执行 `rebase`。

1. 在 [App.tsx](../../../src/App.tsx) 找到路由对应的[页面](../../../src/pages)，沿其导入定位[产品资料](../../../src/content/apps)或[语言字典](../../../src/locales)。核对目标平台、版本、可用下载渠道及截图来源。处理隐私文案时分别核实 Apple 和 HarmonyOS 的实际数据行为，保留各自适用范围。
2. 区分界面语言与正文语言。对照 [语言匹配](../../../src/i18n/config.ts) 和产品自己的回退规则。TraceApp 隐私页有独立繁中与英文正文，Harbor 概览与法律页的可用语言不同。保留正文的语言标记，新增完整译文时复查[索引策略](../../../scripts/seo-policy.mjs)。
3. 站内链接用 [localizedSiteHref](../../../src/lib/site-navigation.ts) 核对。简中默认无前缀，其他语言沿用相应前缀。`/feedback/` 与 `/migrate/` 通过查询参数传递语言。检查已有前缀、锚点、下载文件和外部商店链接。
4. 执行 `node --test scripts/site-localization.test.mjs`。按需加跑 `scripts/site-search.test.mjs`、`scripts/feedback.test.mjs` 或 `scripts/site-analytics.test.mjs`。按[构建与预览入口](../../../SKILLS_SPEC.md)对照默认语言、受影响译文和回退页，检查移动布局、长文本、RTL 与键盘操作。
