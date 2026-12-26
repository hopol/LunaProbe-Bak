<div align="center">

<h1><img src="./docs/images/lunaprobe.svg" width="100%" alt="LunaProbe"></h1>

**One dashboard for your global infrastructure and service health.**

**LunaProbe** is a lightweight, self-hosted monitoring platform built on Cloudflare. It brings together website monitoring, server and subscription management, and smart alerts.

[![Agent release](https://img.shields.io/github/v/release/MarSeventh/LunaProbe?label=Agent&color=2675cc)](https://github.com/MarSeventh/LunaProbe/releases/latest)
[![Total downloads](https://img.shields.io/github/downloads/MarSeventh/LunaProbe/total?label=downloads&color=008f82)](https://github.com/MarSeventh/LunaProbe/releases)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![MIT License](https://img.shields.io/badge/license-MIT-5966c3)](./LICENSE)

[简体中文](./README.md) · English

</div>

![LunaProbe overview with a globe of hosts and monitoring heatmaps](./docs/images/overview-en.webp)

## Features

- **Global overview**: Explore server locations on an interactive globe and spot service health trends with status heatmaps.
- **Website monitoring**: Track uptime and response times for websites and APIs with customizable requests and check rules.
- **Host monitoring**: Monitor resource usage and network traffic in real time, detect server locations automatically, track renewals, and connect via browser-based SSH.
- **Subscription management**: Manage subscriptions in one place, track renewal cycles and spending across currencies, and customize reminders for each service.
- **Alerts**: Get notified of outages, resource threshold breaches, and recoveries via Telegram, Feishu, WeCom, or email.
- **Public status page**: Choose which services to display and share their current status and uptime history with your users.

## Screenshots

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/hosts-en.webp"><img src="./docs/images/hosts-en.webp" width="100%" alt="Grouped hosts with resource usage gauges"></a><br>
      <strong>Host monitoring</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/status-en.webp"><img src="./docs/images/status-en.webp" width="100%" alt="Public status of selected websites and hosts"></a><br>
      <strong>Public status page</strong>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/websites-en.webp"><img src="./docs/images/websites-en.webp" width="100%" alt="Website uptime and response time chart"></a><br>
      <strong>Website monitoring</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/ssh-en.webp"><img src="./docs/images/ssh-en.webp" width="100%" alt="Browser SSH terminal showing server load and memory usage"></a><br>
      <strong>Browser SSH</strong>
    </td>
  </tr>
</table>

## Quick start

For a new dashboard, choose either Cloudflare's deploy button or GitHub Actions.

First, run this command locally **twice** to generate separate values for `JWT_SECRET` and `AGENT_SECRET`:

```bash
openssl rand -hex 32
```

| Worker secret | Purpose |
| --- | --- |
| `JWT_SECRET` | Dashboard sign-in and SSH authorization |
| `AGENT_SECRET` | Initial host registration |

Set these secrets in Cloudflare only. Keep a secure copy separate from your repository and GitHub Actions.

### Option 1: Deploy with Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MarSeventh/LunaProbe)

Connect GitHub, confirm the names of your new repository, Worker and D1 database, and enter both secrets. Cloudflare creates and binds the database, then builds and deploys the dashboard. Once deployed, [sign in](#sign-in).

### Option 2: Deploy with GitHub Actions

1. [Fork LunaProbe](https://github.com/MarSeventh/LunaProbe/fork) and enable GitHub Actions in your fork.
2. Create a **D1 database** in Cloudflare and note its name and ID. Create a blank Worker in **Workers & Pages** and set `name` at the top of [wrangler.toml](./wrangler.toml) in your fork to match it.
3. In the Worker's **Settings → Variables and Secrets**, add both values as **Secret** entries, then save and deploy.

In **your fork → Settings → Secrets and variables → Actions → New repository secret**, add the following:

| Repository secret | Value |
| --- | --- |
| `CF_ACCOUNT_ID` | Cloudflare account ID |
| `CF_API_TOKEN` | Cloudflare API token with permission to read and deploy the target Worker |
| `D1_DATABASE_NAME` | Name of the D1 database you created |
| `D1_DATABASE_ID` | ID of that same database |

Go to **Actions → Deploy to Cloudflare → Run workflow** and select `main`. Future pushes to `main` also run the [deployment workflow](./.github/workflows/deploy.yml). When it finishes, open the Worker's HTTPS URL in Cloudflare.

### Sign in

LunaProbe initializes the database automatically on first use.

> [!IMPORTANT]
> A new dashboard starts with username `admin` and password `admin123`. Restrict access during setup. Change the password immediately under **Settings → Profile**, then review registration under **Settings → User Management**.

## Backups and upgrades

Make a full backup before upgrading. Keep the existing Worker name, secrets and D1 binding. LunaProbe updates the database automatically after deployment.

Save Worker secrets and deployment settings separately. Backups exclude both, and lost backup passphrases cannot be recovered. **Restoring a backup replaces all current accounts and data. A configuration-only restore also clears existing history.**

## Acknowledgements

Thanks to our friends in the [LINUX DO](https://linux.do/u/marseventh/summary) community for always sharing their knowledge and ideas.

The browser terminal uses SSH code adapted from [EdgeSSH](https://github.com/aozorae/EdgeSSH) ([licenses](./frontend/public/licenses/EdgeSSH.txt)), [xterm.js](https://xtermjs.org/) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) ([licenses](./frontend/public/licenses/Terminal-and-font.txt)). Map data comes from [Natural Earth](https://www.naturalearthdata.com/) and flags from [flag-icons](https://github.com/lipis/flag-icons) ([license](./frontend/public/licenses/flag-icons.txt)).

## License and attribution

LunaProbe is an independent fork of [zaunist/xugou](https://github.com/zaunist/xugou), maintained by [MarSeventh](https://github.com/MarSeventh). It retains the original [MIT license](./LICENSE) and copyright notice. Thanks to the original author and all contributors.
