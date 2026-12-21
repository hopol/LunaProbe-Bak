<div align="center">

<h1><img src="./docs/images/lunaprobe.svg" width="100%" alt="LunaProbe"></h1>

**Server resources and website uptime across the globe, at a glance.**

**LunaProbe** is a lightweight monitoring dashboard you host on Cloudflare. It brings websites, APIs and servers into one view.

[![Agent release](https://img.shields.io/github/v/release/MarSeventh/LunaProbe?label=Agent&color=008f82)](https://github.com/MarSeventh/LunaProbe/releases/latest)
[![Deploy to Cloudflare](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-5966c3)](./LICENSE)

[简体中文](./README.md) · English · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Backups and upgrades](#backups-and-upgrades) · [Report an issue](https://github.com/MarSeventh/LunaProbe/issues)

</div>

![LunaProbe overview with a globe of hosts and monitoring heatmaps](./docs/images/overview-en.webp)

## Features

The **global overview** brings together server locations, website and host health, and recent outages and recoveries.

- **Website monitoring**: Organize sites and APIs into folders, track uptime and response times, and customize requests and expected status codes.
- **Host monitoring**: Compare CPU, memory, disk and network usage across groups. Locate hosts automatically and troubleshoot with browser-based SSH.
- **Alerts**: Receive notifications for site outages, offline hosts, resource threshold breaches and recoveries via Telegram, Feishu, WeCom or email.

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

Create a Cloudflare account, [fork LunaProbe](https://github.com/MarSeventh/LunaProbe/fork) and enable GitHub Actions in your fork. A Cloudflare Worker runs the dashboard and scheduled checks. D1 stores your monitoring data.

### 1. Configure Cloudflare

1. Create a **D1 database** and note its name and database ID.
2. In **Workers & Pages**, create a blank Worker. In your fork, set `name` at the top of [wrangler.toml](./wrangler.toml) to that Worker's name. Leave the D1 placeholders intact.
3. Run the following command locally **twice** to generate two different secrets, each with 64 lowercase hexadecimal characters.

```bash
openssl rand -hex 32
```

Open the Worker's **Settings → Variables and Secrets**, add both values as **Secret** entries, then save and deploy.

| Worker secret | Purpose |
| --- | --- |
| `JWT_SECRET` | Dashboard sign-in and SSH authorization |
| `AGENT_SECRET` | Initial host registration |

Set these secrets in Cloudflare only. Keep a secure copy separate from your repository and GitHub Actions.

### 2. Configure GitHub Actions

In **your fork → Settings → Secrets and variables → Actions → New repository secret**, add the following:

| Repository secret | Value |
| --- | --- |
| `CF_ACCOUNT_ID` | Cloudflare account ID |
| `CF_API_TOKEN` | Cloudflare API token with permission to read and deploy the target Worker |
| `D1_DATABASE_NAME` | Database name from step 1 |
| `D1_DATABASE_ID` | ID of that same database |

Go to **Actions → Deploy to Cloudflare → Run workflow** and select `main`. Future pushes to `main` also run the [deployment workflow](./.github/workflows/deploy.yml). When it finishes, open the Worker's HTTPS URL in Cloudflare.

### 3. Sign in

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
