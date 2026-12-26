<div align="center">

<h1><img src="./docs/images/lunaprobe.svg" width="100%" alt="LunaProbe"></h1>

**一屏纵览全球资源，全面掌握服务动态。**

**LunaProbe · 月探** 是一款基于 Cloudflare 的轻量级自托管监控平台，集网站监控、主机管理、服务订阅与智能告警于一体。

[![Agent 版本](https://img.shields.io/github/v/release/MarSeventh/LunaProbe?label=Agent&color=2675cc)](https://github.com/MarSeventh/LunaProbe/releases/latest)
[![累计下载量](https://img.shields.io/github/downloads/MarSeventh/LunaProbe/total?label=downloads&color=008f82)](https://github.com/MarSeventh/LunaProbe/releases)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![MIT License](https://img.shields.io/badge/license-MIT-5966c3)](./LICENSE)

简体中文 · [English](./README_EN.md)

</div>

![月探概览：全球主机分布与监控热力图](./docs/images/overview-zh.webp)

## 功能特色

- **全局概览**：通过交互式地球与状态热力图，直观掌握全球资源分布和服务运行趋势。
- **网站监控**：持续追踪网站与 API 的可用率和响应时间，支持自定义请求与多种检测规则。
- **主机监控**：实时掌握主机资源占用与网络流量，支持自动定位、到期管理和浏览器 SSH。
- **订阅管理**：集中管理各类服务订阅，追踪续费周期、历史支出与多币种费用，支持个性化到期提醒。
- **异常告警**：通过 Telegram、飞书、企业微信和邮件及时接收故障、资源超限及恢复通知。
- **公开状态页**：自定义展示服务运行状态与历史可用率，向用户分享实时监控信息。

## 界面预览

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/hosts-zh.webp"><img src="./docs/images/hosts-zh.webp" width="100%" alt="主机分组与资源占用圆环"></a><br>
      <strong>主机监控</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/status-zh.webp"><img src="./docs/images/status-zh.webp" width="100%" alt="主机与网站的公开运行状态"></a><br>
      <strong>公开状态页</strong>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/websites-zh.webp"><img src="./docs/images/websites-zh.webp" width="100%" alt="网站可用率与响应时间曲线"></a><br>
      <strong>网站监控</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="./docs/images/ssh-zh.webp"><img src="./docs/images/ssh-zh.webp" width="100%" alt="浏览器 SSH 终端中的主机负载与内存信息"></a><br>
      <strong>浏览器 SSH</strong>
    </td>
  </tr>
</table>

## 快速部署

新建面板可通过 Cloudflare 直接部署，也可以使用 GitHub Actions。两种方式任选其一。

先在本机运行下面的命令 **两次**，分别为 `JWT_SECRET` 和 `AGENT_SECRET` 生成两个不同的密钥：

```bash
openssl rand -hex 32
```

| Worker 密钥 | 用途 |
| --- | --- |
| `JWT_SECRET` | 面板登录和 SSH 连接验证 |
| `AGENT_SECRET` | 主机首次注册验证 |

请仅在 Cloudflare 中配置这两个密钥，并将副本保存在安全的地方。

### 方式一：通过 Cloudflare 部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/MarSeventh/LunaProbe)

点击按钮连接 GitHub，确认新仓库、Worker 和 D1 数据库的名称，填入上面的两个密钥。Cloudflare 会自动创建并绑定 D1，构建并部署面板。部署完成后即可[首次登录](#首次登录)。

### 方式二：通过 GitHub Actions 部署

1. [Fork LunaProbe](https://github.com/MarSeventh/LunaProbe/fork)，在自己的仓库启用 GitHub Actions。
2. 在 Cloudflare 创建 **D1 数据库**，记下名称和 ID。在 **Workers & Pages** 创建一个空白 Worker，把仓库中 [wrangler.toml](./wrangler.toml) 顶部的 `name` 改成该 Worker 的名称。
3. 在 Worker 的 **Settings → Variables and Secrets** 中添加上述两个密钥，类型均选 **Secret**，保存并部署。

打开 **你的 Fork → Settings → Secrets and variables → Actions → New repository secret**，添加以下四项：

| Repository secret | 填写内容 |
| --- | --- |
| `CF_ACCOUNT_ID` | Cloudflare 账户 ID（Account ID） |
| `CF_API_TOKEN` | 有权读取和部署目标 Worker 的 Cloudflare API 令牌 |
| `D1_DATABASE_NAME` | 上面创建的 D1 数据库名称 |
| `D1_DATABASE_ID` | 同一数据库的 ID |

在 **Actions → Deploy to Cloudflare → Run workflow** 选择 `main`。以后向 `main` 推送也会触发[部署工作流](./.github/workflows/deploy.yml)。完成后，在 Cloudflare 打开该 Worker 的 HTTPS 地址。

### 首次登录

首次访问时，月探会自动初始化数据库。

> [!IMPORTANT]
> 新面板的默认账号是 `admin`，密码是 `admin123`。请先限制面板访问，登录后立即在 **设置 → 个人资料** 修改密码，再到 **设置 → 用户管理** 确认是否允许新用户注册。

## 备份与升级

升级前请创建完整备份，保留原 Worker 名称、密钥和 D1 绑定。部署后数据库会自动更新。

备份文件不包含 Worker 密钥和部署配置，请单独保存。备份密码丢失后无法找回。**恢复会覆盖当前账号和数据，精简备份还会清空历史记录。**

## 致谢

感谢 [LINUX DO](https://linux.do/u/marseventh/summary) 社区的朋友们一直以来的分享与交流。

浏览器终端使用 [EdgeSSH](https://github.com/aozorae/EdgeSSH) 的 SSH 协议代码（[许可](./frontend/public/licenses/EdgeSSH.txt)）、[xterm.js](https://xtermjs.org/) 和 [JetBrains Mono](https://www.jetbrains.com/lp/mono/)（[许可](./frontend/public/licenses/Terminal-and-font.txt)）。地球数据来自 [Natural Earth](https://www.naturalearthdata.com/)，国旗图标来自 [flag-icons](https://github.com/lipis/flag-icons)（[许可](./frontend/public/licenses/flag-icons.txt)）。

## 许可证与二次开发声明

LunaProbe（月探）由 [MarSeventh](https://github.com/MarSeventh) 基于 [zaunist/xugou](https://github.com/zaunist/xugou) 二次开发并独立维护，沿用 [MIT 许可证](./LICENSE)，保留原项目版权声明。感谢原作者和所有贡献者。
