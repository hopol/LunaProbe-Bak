# LunaProbe Agent

`luna-agent` 是 [LunaProbe（月探）](../README.md) 的主机监控客户端。它采集主机名、IP、操作系统、开机时间、运行时长、CPU、负载、内存、磁盘和网络数据，主动上报给面板。仅检查网站可用性时无需安装。

## 安装和首次注册

在面板的 **主机监控 → 添加客户端** 为每台主机生成一条安装命令。请在 24 小时内首次注册，之后 Agent 仍使用该令牌上报。不要把令牌、服务文件或完整命令贴到公开日志中。

- **Linux**：执行面板命令。[安装脚本](../install-agent.sh) 会下载并校验程序。有 systemd 时使用 root 或 sudo 安装并启动服务；没有 systemd 时按提示手动运行。
- **macOS**：执行面板命令后，在下载目录手动启动。需要后台常驻时可以自行配置 launchd。
- **Windows**：从 [Releases](https://github.com/MarSeventh/LunaProbe/releases/latest) 下载与架构匹配的 `windows-amd64.exe` 或 `windows-arm64.exe` 结尾的文件。用 PowerShell 的 `Get-FileHash` 与 `SHA256SUMS` 核对后，重命名为 `luna-agent.exe`，使用以下相同参数启动。

手动启动示例（请替换地址和令牌）：

```bash
./luna-agent start --server https://monitor.example.com --token YOUR_TOKEN --interval 60
```

## 配置

可以用命令行参数、环境变量或配置文件。默认配置文件是 `~/.luna-agent.yaml`，也可以用 `--config` 指定路径。请限制文件权限，仅让运行 Agent 的用户读取。

| 参数 | 环境变量 | 作用 |
| --- | --- | --- |
| `--server` | `LUNA_SERVER` | 面板根地址，建议使用 HTTPS |
| `--token` | `LUNA_TOKEN` | 本机专属令牌 |
| `--interval` | `LUNA_INTERVAL` | 上报间隔，默认 60 秒 |
| `--proxy` | `LUNA_PROXY` | 数据上报使用的 HTTP 代理 |

安装脚本的 `--github-proxy` 仅代理下载，请只使用可信来源。安装时脚本会把地址和令牌保存到当前用户的 Shell 配置文件中。

## 维护

从 v0.3.0 起，主机卡片显示系统运行时长，详情页可查看开机时间和最后上报时间。升级后首次上报即可显示，无需重新注册。主机离线时，运行时长停留在最后一次采样值。

新安装的 Linux 服务名为 `luna-agent.service`。检查状态和最近的日志：

```bash
sudo systemctl status luna-agent
sudo journalctl -u luna-agent -n 50
```

使用安装时的用户运行以下更新命令。校验通过后才会替换程序。手动安装时请在程序所在目录执行，更新后用原配置手动重启。

```bash
curl -fsSL https://raw.githubusercontent.com/MarSeventh/LunaProbe/main/install-agent.sh | bash -s -- update
```

### GitHub 下载代理

无法直连 GitHub 时，新安装可在面板的「添加客户端」页面勾选「启用 GitHub 代理」。更新已有 Agent 时，脚本本身、校验文件和二进制都需要通过代理下载。下面以 `gh-proxy.com` 为例，可替换成你信任的同类代理前缀。

```bash
proxy=https://gh-proxy.com/
curl -fsSL "${proxy}https://raw.githubusercontent.com/MarSeventh/LunaProbe/main/install-agent.sh" | bash -s -- update --github-proxy "$proxy"
```

不传 `--github-proxy` 时默认直连。传入 `--github-proxy auto` 时，脚本先直连下载发布文件，网络请求失败后才改用 `https://gh-proxy.com/`。此参数不影响前面的 `curl`，也不会改变 Agent 的上报路径。校验失败会终止更新。

代理可以修改脚本、程序和同源校验文件。SHA-256 能检查下载损坏，不能证明代理可信。对来源有疑虑时，请从可直连 GitHub 的设备核对文件后再传到服务器。

### 旧版 systemd 服务迁移

如果由旧脚本安装，`update` 会把 `/usr/local/bin/xugou-agent` 和 `xugou-agent.service` 迁移为 `/usr/local/bin/luna-agent` 和 `luna-agent.service`，保留面板地址、令牌、其他启动参数及开机自启设置。切换时上报会短暂中断。脚本检查新服务启动状态后才清理旧文件，切换失败时尝试恢复原服务。

服务内和当前安装用户 Shell 配置文件中的 `XUGOU_*` 变量将改为 `LUNA_*`。重新打开终端即可使用新变量。新旧服务或变量冲突、存在 systemd 覆盖配置或外部环境文件时，脚本会停止自动迁移，请先检查自定义配置。手动安装仍可读取旧版 `.xugou-agent.yaml` 和 `XUGOU_*` 环境变量。

使用 `main` 分支的脚本更新时，`update` 会把 systemd 服务文件中 `ExecStart` 的旧间隔参数合并为 `--interval`（秒）。优先保留已有的 `--interval` 或 `-i`，其次取 `--report-interval`，最后取 `--collect-interval`。例如 `--collect-interval 10 --report-interval 300` 会改为 `--interval 300`，采集与上报均每 300 秒执行一次。无法安全解析时会在替换程序前停止。手写的启动脚本或 systemd 覆盖文件需自行检查。

### 卸载

卸载时将末尾的 `update` 换为 `uninstall`。手动运行的客户端请先停止进程。另请清理 Shell 配置文件中保存的变量，按需从面板移除主机。

## 从源码构建

使用 Go 1.24 或更高版本，在本仓库的 `agent/` 目录执行：

```bash
go test ./...
go build -trimpath -o luna-agent .
./luna-agent version
```

## 许可证与二次开发声明

本客户端随 LunaProbe 独立维护，基于 [zaunist/xugou](https://github.com/zaunist/xugou) 二次开发，沿用 [MIT 许可证](../LICENSE)。
