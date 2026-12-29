# 用量与额度统计

<!-- stable-version: 0.4.2 -->

简体中文 · [English](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/README.en.md)

按日期和供应商查看 Token 用量、费用估算和套餐剩余额度。

已验证 DSH 0.4.0-rc.1 的源码、自动化检查及隔离 Web 加载，尚未在该版 Desktop 实测。

## 安装与使用

在 DSH Desktop 的「插件 → 添加插件 → Git 仓库」中粘贴以下地址，安装后完全退出并重新打开 DSH。

```text
https://github.com/iBobby-DSH-Plugins/dsh-usage-stats.git
```

打开侧边栏「用量/余额」，选择供应商和月份，点击日期查看当日明细或导出记录。

![演示会话的 Token 统计和日历](https://raw.githubusercontent.com/iBobby-DSH-Plugins/dsh-usage-stats/main/docs/images/daily-tokens.webp)

## 如何显示额度？

打开左下角「用量/余额」，选择供应商，在账户卡片下展开「余额 / 额度显示配置」。支持的账户会在模型选择器旁显示额度。电脑上悬停查看套餐详情，手机上轻点额度打开，点卡片外关闭。请勿同时安装上游同名包。

Token 来自 DSH 用量事件。额度查询依赖供应商接口或宿主服务，缺失值不按零计算。**费用为估算值，请以供应商账单为准。**

多个账号共用同一周期时，圆环默认显示该周期的最低剩余额度。手动指定窗口时优先显示数字对应的窗口。

[供应商配置](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/configuration.md) · [统计与导出](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/usage-and-api.md)

## 来源与许可

iBobby 的原创代码和文档采用 [MITNC-1.0](LICENSE)。[Ychris12138/dsh-usage-stats 的上游内容](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/THIRD_PARTY_NOTICES.md)保留 MIT 许可，不受 MITNC 附加限制。
