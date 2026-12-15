<div align="center">

<h1><img src="./docs/images/lunaprobe.svg" width="100%" alt="LunaProbe"></h1>

**Server resources and website uptime across the globe, at a glance.**

**LunaProbe** is a self-hosted monitoring dashboard built on Cloudflare Workers and D1, with multi-channel alerts, browser-based SSH and public status pages.

[![Agent release](https://img.shields.io/github/v/release/MarSeventh/LunaProbe?label=Agent&color=008f82)](https://github.com/MarSeventh/LunaProbe/releases/latest)
[![Deploy to Cloudflare](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-5966c3)](./LICENSE)

[简体中文](./README.md) · English · [Quick start](#quick-start) · [Connect a host](#connect-a-host) · [Backups and upgrades](#backups-and-upgrades) · [Report an issue](https://github.com/MarSeventh/LunaProbe/issues)

</div>

![LunaProbe overview with uptime gauges, a globe of hosts and failing checks listed first](./docs/images/overview-en.webp)

To check a website, add its URL. **No agent is required.** If a site slows down, install `luna-agent` on its host to compare load, memory and network metrics, then open an SSH terminal without leaving the dashboard.

## Screenshots

Select **Issues** on the overview to isolate failing checks, or use <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> to find a site, host, group, region or IP. Rotate the globe, zoom in or focus on a specific server.

| Monitoring | Sharing and operations |
| :--- | :--- |
| [![Grouped host cards with CPU, memory and disk gauges](./docs/images/hosts-en.webp)](./docs/images/hosts-en.webp)<br>**Host monitoring** · Group servers and compare resource usage | [![Public status page with selected servers and an API](./docs/images/status-en.webp)](./docs/images/status-en.webp)<br>**Public status page** · Share only the hosts and sites you select |
| [![Site folders, daily availability and response times](./docs/images/websites-en.webp)](./docs/images/websites-en.webp)<br>**Website monitoring** · See 30 days of uptime and 24 hours of latency | [![Browser SSH terminal showing load, memory and agent status](./docs/images/ssh-en.webp)](./docs/images/ssh-en.webp)<br>**Browser SSH** · Open a shell from a server card |

Select an image to enlarge it. Hosts, addresses, metrics and terminal output are simulated.

## Quick start

You'll need a Cloudflare account and a [fork of LunaProbe](https://github.com/MarSeventh/LunaProbe/fork) with GitHub Actions enabled. A single Worker serves the dashboard and API. D1 stores the data, and a Cron Trigger schedules website checks. You don't need a separate server for the dashboard.

### 1. Create the Cloudflare resources

1. Create a **D1 database** and note its name and database ID.
2. In your fork, set `name` at the top of [wrangler.toml](./wrangler.toml) to your chosen Worker name. Leave the D1 placeholders intact. In **Workers & Pages**, create a blank Worker with that name. For an upgrade, keep your existing Worker and database.
3. Open the Worker's **Settings → Variables and Secrets**. Add both entries below as **Secret** bindings, then save and deploy.

| Worker secret | Purpose |
| --- | --- |
| `JWT_SECRET` | Verifies dashboard sessions and signs short-lived SSH tickets |
| `AGENT_SECRET` | Signs and verifies initial agent registration tokens |

Run this locally **once per secret**:

```bash
openssl rand -hex 32
```

Use two different values, each with 64 lowercase hexadecimal characters. Keep both out of Git, plaintext variables and GitHub Actions. Wrangler preserves these secrets when redeploying the same Worker.

### 2. Configure GitHub Actions

In **your fork → Settings → Secrets and variables → Actions → New repository secret**, add the following:

| Repository secret | Value |
| --- | --- |
| `CF_ACCOUNT_ID` | Cloudflare account ID, not a domain's zone ID |
| `CF_API_TOKEN` | Cloudflare API token with permission to read and deploy the target Worker |
| `D1_DATABASE_NAME` | Database name from step 1 |
| `D1_DATABASE_ID` | ID of that same database |

Go to **Actions → Deploy to Cloudflare → Run workflow** and select `main`. Future pushes to `main` also run the [deployment workflow](./.github/workflows/deploy.yml). When it finishes, open the Worker's HTTPS URL in Cloudflare.

### 3. Sign in and add your first check

> [!IMPORTANT]
> A new database starts with username `admin` and password `admin123`. Restrict access to the dashboard during setup. Immediately change the password under **Settings → Profile**, then review registration under **User Management**.

The first API request initializes D1 and applies pending migrations. There's no SQL to import. In **Sites → Create Monitor**, enter your site's URL, check interval and expected status code. The scheduler runs every minute by default. You can also trigger a check from the site details.

- **Organize sites**: Name two monitors `Luna / API` and `Luna / Web` to group them in one folder. Configure the request method, headers, body and timeout for API checks.
- **Get alerts**: Add Telegram, Feishu, WeCom or Resend email under **Settings → Notifications**. Select events for outages, offline hosts, recovery and resource thresholds.
- **Publish a status page**: Under **Settings → Status Page**, add a title and description, select monitors, preview the page and share its link. Public pages omit host IP and location fields. Avoid sensitive details in host names.

## Connect a host

1. Under **Hosts → Add Agent**, generate a separate installation command for each server. Complete initial registration within **24 hours**. The agent keeps using its token for reports. Keep commands, service files and screenshots containing tokens private.
2. Run the command on the target machine. The [installer](./install-agent.sh) downloads binaries from [GitHub Releases](https://github.com/MarSeventh/LunaProbe/releases/latest) and verifies SHA-256 checksums. Linux with systemd supports automatic service setup. On macOS, start the binary manually. On Windows, download the matching `.exe`. All three platforms support AMD64 and ARM64.
3. After the first report, use the **More** menu on a host card to assign a group. Select **Reorder** to move hosts. D1 keeps groups and ordering in sync across devices.

[Agent guide (Chinese)](./agent/README.md) · [GitHub download proxy](./agent/README.md#github-下载代理) · [Updates and migration](./agent/README.md#维护) · [Uninstall](./agent/README.md#卸载)

### Location and SSH

The Worker stores the egress IP and approximate location supplied by Cloudflare in D1. No third-party geolocation request is needed. If the agent uses a proxy, you may see the proxy's location. Use **Hosts → More actions → Edit Agent** to override the country, city or coordinates. Switch back to automatic detection to use the latest reported location. Globe arcs are visual effects, not measured traffic.

Over HTTPS, administrators can open the terminal on their own host cards. Enter the SSH username, port (default `22`) and password or private key. **Verify the SHA256 host fingerprint through a trusted channel on first use and whenever it changes.** Only the fingerprint is remembered locally. SSH credentials are not stored in D1 or dashboard backups.

<details>
<summary>Why is my host online but SSH won't connect?</summary>

Agents make outbound reports. SSH requires the Worker to reach the host's reported egress IP and TCP port from the public internet. Check the IP, port and firewall. Editing the map location won't change the connection target. Private addresses, shared proxies and NAT without port forwarding don't support direct connections.

The WebSocket ticket expires after 30 seconds. A session lasts up to four hours. Reconnect after a page reload, network interruption or server-initiated rekey.

</details>

## Backups and upgrades

Over HTTPS, open **Settings → Backup & restore** as an administrator, verify your login password and choose a separate backup passphrase of at least 12 characters. Your browser encrypts and downloads a `.lunaprobe` file locally. The passphrase never reaches the server and cannot be recovered. Store it separately from the file.

| Mode | Contents |
| --- | --- |
| Full | Accounts, password hashes, agent tokens, locations, layout, monitors, notifications, status pages, settings and retained history |
| Configuration only | The same configuration without historical metrics, daily statistics or notification history |

> [!WARNING]
> Restore replaces all business data. A configuration-only restore also clears history. Keep separate copies of Worker secrets and deployment settings. Backups do not include these or migration records.

<details>
<summary>Restore procedure, encryption and size limits</summary>

1. Restore trusted files only. Your browser derives a key with PBKDF2-SHA256 (600,000 iterations and a random salt), decrypts the file using AES-256-GCM and sends the configuration to the current Worker for schema checks.
2. Check the preview, verify the admin password and save the pre-restore safety copy with the same passphrase. Moving to another instance requires a compatible schema. Avoid concurrent edits: changes made after the safety copy won't be preserved.
3. Final writes use one D1 transaction that rolls back on failure. If disconnected, refresh to verify the result before retrying. Everyone must sign in again after a successful restore. To undo, restore the safety copy. Existing agents in the backup can keep using the same reporting domain without reinstallation.

Limits: 128 MiB per file, 4 MiB for all configuration and 1.5 MB per configuration table or individual history record. For larger databases, use native D1 export. Migration `0009` creates a staging table for history chunks. A successful restore clears its chunks, and a scheduled task cleans up interrupted restores.

</details>

<details>
<summary>Upgrading older deployments and troubleshooting</summary>

- Back up D1, set both secrets on the original Worker and deploy. Migration `0010` adds location fields automatically. Existing agents populate them on the next report.
- After upgrading from the legacy signing scheme, sign in again and regenerate unused installation commands. Key rotation doesn't revoke registered device tokens. Review existing notification destinations and avoid rolling back to releases that sign with Worker version IDs.
- If the workflow reports a missing secret, check the account, Worker name and binding type. It verifies names, not values. If deployment succeeds but login fails, check the secret format and D1 binding.
- To distribute your own agent, update the [install command](./frontend/src/pages/agents/CreateAgent.tsx) and [download URL](./install-agent.sh). Push a version tag starting with `v` to [build and publish](./.github/workflows/build.yml) release assets. Anonymous installation requires a public script and releases.

</details>

## Local development

Use Node.js 22 and pnpm 9. Building the agent also requires Go 1.24 or later. Set separate development keys in an untracked `.dev.vars` file at the repository root using the same two Worker secret names, one assignment per line.

```bash
pnpm install --frozen-lockfile
pnpm run build:frontend
pnpm --dir backend exec wrangler dev --config ../wrangler.toml --local --port 8787
```

Run `pnpm run dev:frontend` in another terminal and open [localhost:5173](http://localhost:5173). Vite proxies `/api` to the local Worker. Use local D1 storage and keep production credentials out of the development environment.

## Acknowledgements

The SSH client adapts [EdgeSSH](https://github.com/aozorae/EdgeSSH) under [Apache 2.0 and related licenses](./frontend/public/licenses/EdgeSSH.txt). The terminal uses [xterm.js](https://xtermjs.org/) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) ([licenses](./frontend/public/licenses/Terminal-and-font.txt)). Map data comes from [Natural Earth](https://www.naturalearthdata.com/).

## License and attribution

LunaProbe is an independent fork of [zaunist/xugou](https://github.com/zaunist/xugou), maintained by [MarSeventh](https://github.com/MarSeventh). Changes include manual host grouping and ordering, resource gauges, website folders, the host globe, browser SSH, encrypted backups, separate signing keys and an independent agent release pipeline. Thanks to the original author and contributors. The project retains the original [MIT license](./LICENSE) and copyright notice.
