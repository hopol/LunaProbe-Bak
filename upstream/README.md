<div align="center">

<h1><img src="./docs/images/lunaprobe.svg" width="100%" alt="LunaProbe"></h1>

**全球主机资源与网站可用性，一屏尽览。**

**LunaProbe · 月探** 是基于 Cloudflare Workers 和 D1 的自托管监控面板，支持多渠道告警、浏览器 SSH 和公开状态页。

[![Agent release](https://img.shields.io/github/v/release/MarSeventh/LunaProbe?label=Agent&color=008f82)](https://github.com/MarSeventh/LunaProbe/releases/latest)
[![Deploy to Cloudflare](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/MarSeventh/LunaProbe/actions/workflows/deploy.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-5966c3)](./LICENSE)

简体中文 · [English](./README_EN.md) · [快速部署](#快速部署) · [接入主机](#接入主机) · [备份与升级](#备份与升级) · [反馈问题](https://github.com/MarSeventh/LunaProbe/issues)

</div>

![月探概览：网站和主机健康度、全球节点与优先显示的异常项](./docs/images/overview-zh.webp)

只看网站是否在线？添加 URL 即可，**不用安装 Agent**。需要排查响应变慢的原因时，在服务器上运行 `luna-agent`，就能在同一面板查看负载、内存和网络数据，或直接打开 SSH 终端。

## 界面预览

在概览里点 **需处理** 筛出异常项，或按 <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> 搜索网站、主机、分组、地区或 IP。地球支持旋转、缩放和定位主机。

| 主机与网站 | 分享与运维 |
| :--- | :--- |
| [![主机分组与 CPU、内存、磁盘占用圆环](./docs/images/hosts-zh.webp)](./docs/images/hosts-zh.webp)<br>**主机监控** · 分组排序，横向比较资源占用 | [![展示选定主机和 API 的公开状态页](./docs/images/status-zh.webp)](./docs/images/status-zh.webp)<br>**公开状态页** · 只分享你选中的主机与网站 |
| [![网站监控目录、每日可用性和响应时间曲线](./docs/images/websites-zh.webp)](./docs/images/websites-zh.webp)<br>**网站监控** · 对照 30 天可用性与 24 小时延迟 | [![浏览器 SSH 终端中查看主机负载、内存和 Agent 状态](./docs/images/ssh-zh.webp)](./docs/images/ssh-zh.webp)<br>**SSH 终端** · 从主机卡片进入终端排查问题 |

图片可点击放大。所有主机、地址、指标和终端输出均为演示数据。

## 快速部署

你需要一个 Cloudflare 账户，以及一个启用了 GitHub Actions 的 [LunaProbe Fork](https://github.com/MarSeventh/LunaProbe/fork)。一个 Worker 同时提供面板和 API，D1 保存数据，Cron Trigger 定时检查网站。无需另租服务器运行面板。

### 1. 在 Cloudflare 创建资源

1. 创建 **D1 数据库**，记下数据库名称和 ID。
2. 在自己的 Fork 中把 [wrangler.toml](./wrangler.toml) 顶部的 `name` 改成你选定的 Worker 名称，保留 D1 占位符。在 **Workers & Pages** 创建同名空白 Worker。已有部署请沿用原 Worker 和数据库。
3. 打开该 Worker 的 **Settings → Variables and Secrets**，分别添加下表中的两项，类型选择 **Secret**，保存并部署。

| Worker Secret | 用途 |
| --- | --- |
| `JWT_SECRET` | 验证面板登录会话，并为 SSH 连接签发短期票据 |
| `AGENT_SECRET` | 签发和验证 Agent 首次注册令牌 |

在本机为每个 Secret **分别运行一次**：

```bash
openssl rand -hex 32
```

两个值都应为 64 个小写十六进制字符，且不能相同。不要把它们写进 Git、明文变量或 GitHub Actions。Wrangler 重新部署同一个 Worker 时会保留这些 Secret。

### 2. 在 GitHub 配置自动部署

打开 **你的 Fork → Settings → Secrets and variables → Actions → New repository secret**，添加以下四项：

| Repository secret | 填写内容 |
| --- | --- |
| `CF_ACCOUNT_ID` | Cloudflare 账户 ID，不是域名的 Zone ID |
| `CF_API_TOKEN` | 有权读取和部署目标 Worker 的 Cloudflare API 令牌 |
| `D1_DATABASE_NAME` | 第一步创建的数据库名称 |
| `D1_DATABASE_ID` | 同一数据库的 ID |

在 **Actions → Deploy to Cloudflare → Run workflow** 选择 `main`。以后向 `main` 推送也会触发[部署工作流](./.github/workflows/deploy.yml)。完成后，在 Cloudflare 打开该 Worker 的 HTTPS 地址。

### 3. 登录，添加第一个监控

> [!IMPORTANT]
> 新数据库的初始账号是 `admin`，密码是 `admin123`。请先限制面板访问，登录后立即在 **设置 → 个人资料** 修改密码，并到 **用户管理** 确认是否允许新用户注册。

首次 API 请求会自动建表并应用待执行的迁移，无需手动导入 SQL。打开 **网站 → 创建监控**，填写你的网站 URL、检查间隔和预期状态码。默认定时任务每分钟运行一次，也可以在网站详情里手动检查。

- **按目录整理网站**：把监控命名为 `Luna / API` 和 `Luna / Web`，它们就会归到同一个目录。检查接口时还可设置请求方法、请求头、请求体和超时时间。
- **接收告警**：在 **设置 → 通知** 添加 Telegram、飞书、企业微信或 Resend 邮件渠道，选择要接收的网站故障、主机离线、恢复和资源阈值通知。
- **发布状态页**：在 **设置 → 状态页** 填写标题和说明，勾选要展示的监控，预览后分享链接。公开页面不显示主机 IP 和定位信息，主机名也请避免包含敏感信息。

## 接入主机

1. 打开 **主机 → 添加客户端**，为每台主机单独生成一条安装命令。请在 **24 小时内**完成首次注册。注册后 Agent 会继续用该令牌上报，请勿公开完整命令、服务配置或含令牌的截图。
2. 在目标主机执行命令。[安装脚本](./install-agent.sh) 从 [GitHub Releases](https://github.com/MarSeventh/LunaProbe/releases/latest) 下载程序并校验 SHA-256。Linux 配合 systemd 可自动安装服务；macOS 需手动启动；Windows 请下载对应的 `.exe`。三个平台都支持 AMD64 和 ARM64。
3. 等待首条上报，在主机卡片的 **更多** 菜单里分组，点 **调整排序** 移动主机。分组和顺序保存在 D1，换设备也能看到。

[Agent 安装与配置](./agent/README.md) · [GitHub 下载代理](./agent/README.md#github-下载代理) · [更新与旧服务迁移](./agent/README.md#维护) · [卸载](./agent/README.md#卸载)

### 位置识别与 SSH

Worker 从 Cloudflare 提供的请求信息读取出口 IP 和大致位置，保存在 D1，不向第三方定位服务发送 IP。使用代理时，显示的可能是代理出口。通过 **主机 → 更多操作 → 编辑客户端** 修改国家或地区、城市和坐标，切回自动识别即可恢复最新上报位置。地球连线仅用于展示，不代表实测网络流量。

管理员通过 HTTPS 打开自己名下的主机卡片，点击终端图标，填写 SSH 用户名、端口（默认 `22`）和密码或私钥。**首次连接或指纹变化时，请通过可信渠道核对 SHA256 主机指纹。** 浏览器只记住指纹，SSH 凭据不写入 D1 或面板备份。

<details>
<summary>为什么主机在线，却连不上 SSH？</summary>

Agent 主动向面板上报，而 SSH 需要 Worker 能从公网连接到主机的上报出口 IP 和指定 TCP 端口。请检查出口 IP、端口和防火墙。修改地图位置不会改变连接地址；内网、共享代理出口或没有端口映射的 NAT 主机无法直接连接。

建立 WebSocket 的票据有效期为 30 秒，单次会话最长 4 小时。页面刷新、网络中断或服务器发起密钥重协商后需要重新连接。

</details>

## 备份与升级

管理员通过 HTTPS 打开 **设置 → 备份与恢复**，验证登录密码，再设置至少 12 个字符的备份密码。浏览器在本地加密并下载 `.lunaprobe` 文件。备份密码不会发送给服务器，丢失后无法找回，请与文件分开保管。

| 备份模式 | 包含内容 |
| --- | --- |
| 完整 | 用户、密码哈希、Agent 令牌、位置与布局、监控、通知、状态页、系统设置，以及现有历史记录 |
| 精简 | 保留上述配置，排除历史指标、每日统计和通知历史 |

> [!WARNING]
> 恢复会替换全部业务数据，精简恢复还会清空历史记录。Worker Secrets、部署配置和迁移记录不在备份中，请单独保管。

<details>
<summary>恢复流程、加密方式和容量限制</summary>

1. 只恢复可信文件。浏览器用 PBKDF2-SHA256（60 万次迭代、随机盐）派生密钥，通过 AES-256-GCM 解密，并把配置交给当前 Worker 校验表结构。
2. 核对预览，验证管理员密码，并用同一备份密码保存恢复前的完整副本。跨环境恢复需使用兼容表结构。请在低峰操作，副本生成后的写入不会保留。
3. 最终写入在一个 D1 事务内完成，失败回滚。响应中断时先刷新核实。成功后所有用户需重新登录；要撤销，可再次恢复先前的副本。上报域名不变时，备份内已注册的 Agent 无需重装。

文件上限 128 MiB，配置总计 4 MiB，单张配置表或单条历史明细上限 1.5 MB。大库建议使用 D1 原生导出。迁移 `0009` 创建历史分片暂存表，恢复完成后清空本次分片，中断残留由定时任务清理。

</details>

<details>
<summary>从旧版升级与部署排错</summary>

- 先备份 D1，在原 Worker 上设置两个 Secret，再部署新代码。迁移 `0010` 自动补齐定位字段，旧版 Agent 下一次上报即可定位。
- 从旧签名机制升级后，请重新登录并重新生成未使用的安装命令。更换签名密钥不会撤销已注册的设备令牌。核对历史通知渠道，避免回滚到使用 Worker 版本 ID 签名的版本。
- 部署提示缺少 Secret 时，检查账户、Worker 名称和变量类型。工作流只能核对 Secret 名称，不能校验密钥值。若部署成功但无法登录，请检查密钥格式和 D1 绑定。
- 自行分发 Agent 时，请同步修改[前端安装命令](./frontend/src/pages/agents/CreateAgent.tsx)和[脚本下载地址](./install-agent.sh)，推送以 `v` 开头的版本标签触发[构建发布](./.github/workflows/build.yml)。匿名安装需能访问公开脚本和发布文件。

</details>

## 本地开发

使用 Node.js 22、pnpm 9。只有构建 Agent 时才需要 Go 1.24 或更高版本。将独立的开发密钥写入根目录的 `.dev.vars`，每行一项，名称与 Worker Secret 相同。不要提交该文件。

```bash
pnpm install --frozen-lockfile
pnpm run build:frontend
pnpm --dir backend exec wrangler dev --config ../wrangler.toml --local --port 8787
```

另开终端运行 `pnpm run dev:frontend`，访问 [localhost:5173](http://localhost:5173)。Vite 将 `/api` 转发至本地 Worker。使用本地 D1，不要填入生产凭据。

## 致谢

SSH 协议代码改编自 [EdgeSSH](https://github.com/aozorae/EdgeSSH)，保留 [Apache 2.0 及相关许可](./frontend/public/licenses/EdgeSSH.txt)。终端使用 [xterm.js](https://xtermjs.org/)，字体使用 [JetBrains Mono](https://www.jetbrains.com/lp/mono/)（[许可说明](./frontend/public/licenses/Terminal-and-font.txt)）。地球数据来自 [Natural Earth](https://www.naturalearthdata.com/)。

## 许可证与二次开发声明

LunaProbe（月探）由 [MarSeventh](https://github.com/MarSeventh) 基于 [zaunist/xugou](https://github.com/zaunist/xugou) 二次开发并独立维护。主要改动包括主机分组和手动排序、资源圆环卡片、网站监控目录、主机定位与交互地球、浏览器 SSH、加密备份、独立签名密钥及 Agent 发布流程。感谢原作者和所有贡献者。项目沿用 [MIT 许可证](./LICENSE)，保留原项目版权声明。
