# Usage & Quotas

[简体中文](README.md) · English

Review token usage, estimated costs and remaining quotas by date and provider.

DSH 0.4.0-rc.1 verified by source review, automated checks and isolated Web loading. Desktop testing on this version is pending.

## Install and use

In DSH Desktop, open Plugins → Add plugin → Git repository and paste this URL. Quit and reopen DSH after installation.

```text
https://github.com/iBobby-DSH-Plugins/dsh-usage-stats.git
```

Open Usage / Balance in the sidebar. Select a provider and month, then choose a date to inspect or export records.

![Token counts and calendar for a demo session](https://raw.githubusercontent.com/iBobby-DSH-Plugins/dsh-usage-stats/main/docs/images/daily-tokens.webp)

## How do I see quotas?

Open the bottom-left usage panel, select a provider and expand **Balance / quota monitoring** below its account card. Supported accounts show quota beside the model selector. Hover over the quota for plan details, or tap it on a touchscreen and tap outside to dismiss. Avoid installing the upstream package alongside this fork.

Token counts come from DSH usage events. Quotas depend on provider APIs or host services. Missing data stays unknown. **Check your provider bill for actual charges.**

Across accounts, rings show the lowest remaining quota for each period by default. A manually selected window takes priority so its ring matches the number.

[Providers](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/configuration.md) · [Usage and export](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/usage-and-api.md)

## Sources and licensing

Original code and documentation by iBobby use [MITNC-1.0](LICENSE). [Upstream material from Ychris12138/dsh-usage-stats](https://github.com/iBobby-DSH-Plugins/dsh-usage-stats/blob/main/docs/THIRD_PARTY_NOTICES.md) remains under MIT, exempt from MITNC restrictions.
