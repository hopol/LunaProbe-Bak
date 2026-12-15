#!/usr/bin/env bash

set -e

# --- 配置 ---
AGENT_NAME="luna-agent"
LEGACY_NAME="xugou-agent"
DOWNLOAD_BASE_URL="https://github.com/MarSeventh/LunaProbe/releases/latest/download"
DEFAULT_GITHUB_PROXY="https://gh-proxy.com/"
GITHUB_PROXY=""
AUTO_PROXY=false
AGENT_INSTALL_PATH="/usr/local/bin/${AGENT_NAME}"
SERVICE_NAME="${AGENT_NAME}.service"
SERVICE_FILE_PATH="/etc/systemd/system/${SERVICE_NAME}"
LEGACY_SERVICE="${LEGACY_NAME}.service"
LEGACY_UNIT="/etc/systemd/system/${LEGACY_SERVICE}"
LEGACY_BINARY="/usr/local/bin/${LEGACY_NAME}"

# --- 默认参数 ---
SERVER_URL=""
AGENT_TOKEN=""
AGENT_INTERVAL="60" # 默认间隔60秒

# --- 环境变量相关函数 ---
detect_shell_rc() {
  if [ -n "${ZSH_VERSION:-}" ] && [ -f "$HOME/.zshrc" ]; then
    echo "$HOME/.zshrc"
  elif [ -f "$HOME/.bashrc" ]; then
    echo "$HOME/.bashrc"
  elif [ -f "$HOME/.profile" ]; then
    echo "$HOME/.profile"
  else
    echo "$HOME/.bashrc"
  fi
}

set_env_vars() {
  local rc_file
  rc_file=$(detect_shell_rc)
  # 令牌写入配置文件时只允许当前用户读取。
  local tmp
  tmp=$(mktemp "${rc_file}.XXXXXXXX")
  if [[ -f "$rc_file" ]]; then
    awk '!/^export LUNA_(SERVER|TOKEN)=/' "$rc_file" > "$tmp"
  fi
  printf 'export LUNA_SERVER="%s"\nexport LUNA_TOKEN="%s"\n' "$SERVER_URL" "$AGENT_TOKEN" >> "$tmp"
  mv "$tmp" "$rc_file"
  echo "已将 LUNA_SERVER 和 LUNA_TOKEN 写入 $rc_file"

  # 让环境变量立即生效（仅限交互式 shell）
  if [[ $- == *i* ]]; then
    source "$rc_file"
    echo "已自动刷新环境变量（source $rc_file）"
  else
    echo "请手动执行：source $rc_file 以使环境变量立即生效"
  fi
}

# --- 辅助函数 ---
print_usage() {
  echo "用法: $0 [command] [options]"
  echo ""
  echo "Commands:"
  echo "  install (default)    下载、安装并配置 ${AGENT_NAME}."
  echo "                       在 Linux 上会尝试注册为 systemd 服务."
  echo "  update               更新 ${AGENT_NAME} 到最新版."
  echo "                       会保留已有 systemd 服务配置并重启服务。"
  echo "  uninstall            卸载 ${AGENT_NAME}."
  echo "                       在 Linux 上会尝试移除 systemd 服务."
  echo "  help                 显示此帮助信息."
  echo ""
  echo "安装和更新选项："
  echo "  --github-proxy <url> 指定可信的 GitHub 下载代理前缀，默认直连。"
  echo "  --github-proxy auto  直连失败时改用 ${DEFAULT_GITHUB_PROXY}。"
  echo ""
  echo "Options for 'install' command:"
  echo "  --server <url>       必需. 服务器地址 (例如: http://localhost:8787)."
  echo "  --token <token>      必需. Agent 认证令牌."
  echo "  --interval <seconds> 可选. Agent 心跳间隔 (默认为 ${AGENT_INTERVAL} 秒)."
  echo ""
  echo "示例:"
  echo "  $0 install --server http://localhost:8787 --token yoursecrettoken"
  echo "  $0 --server http://localhost:8787 --token yoursecrettoken --interval 300"
  echo "  $0 update"
  echo "  $0 update --github-proxy ${DEFAULT_GITHUB_PROXY}"
  echo "  $0 uninstall"
  exit "${1:-1}"
}

# --- SUDO 权限处理 ---
SUDO_CMD=""
if [[ $EUID -ne 0 ]]; then
  if command -v sudo &> /dev/null; then
    SUDO_CMD="sudo"
  else
    echo "错误: 此脚本需要 root 权限或 sudo 命令来进行某些操作 (例如 systemd 服务管理)。" >&2
    # For non-Linux or non-service operations, we might not need to exit immediately.
    # We'll check specifically where sudo is needed.
  fi
fi

# --- 检测操作系统和架构 ---
OS_TYPE=$(uname -s)
OS_ARCH=$(uname -m)
PLATFORM=""
ARCH=""
EXTENSION=""

detect_os_arch() {
  case "$OS_TYPE" in
    Linux)
      PLATFORM="linux"
      ;;
    Darwin)
      PLATFORM="darwin"
      ;;
    CYGWIN*|MINGW*|MSYS*|Windows_NT)
      PLATFORM="windows"
      EXTENSION=".exe"
      ;;
    *)
      echo "错误: 不支持的操作系统: $OS_TYPE" >&2
      exit 1
      ;;
  esac

  case "$OS_ARCH" in
    x86_64|amd64)
      ARCH="amd64"
      ;;
    arm64|aarch64)
      ARCH="arm64"
      ;;
    *)
      # For Windows, we might have 386, but our download URL structure doesn't show it.
      # We'll rely on the user to pick the correct Windows binary if OS_ARCH is not amd64/arm64.
      if [ "$PLATFORM" != "windows" ]; then
        echo "错误: 不支持的系统架构: $OS_ARCH for $PLATFORM" >&2
        exit 1
      fi
      # For Windows, if arch is not amd64 or arm64, we'll let the user decide.
      # The script will print download links for common architectures.
      ;;
  esac
}

download_file() {
  local retries=2
  if [[ "$AUTO_PROXY" == true ]]; then
    retries=0
  fi
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --connect-timeout 8 --max-time 180 --retry "$retries" -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then
    wget -T 30 -t "$((retries + 1))" -qO "$2" "$1"
  else
    echo "请先安装 curl 或 wget。" >&2
    exit 1
  fi
}

# 仅在用户明确选择 auto 时允许切换来源；校验失败不会触发重试。
download_release_file() {
  local url="${DOWNLOAD_BASE_URL}/$1"
  local output="$DOWNLOAD_DIR/$1"
  if [[ "$AUTO_PROXY" == true ]]; then
    if download_file "$url" "$output"; then
      return 0
    fi
    echo "GitHub 直连失败，本次下载改用 ${DEFAULT_GITHUB_PROXY}" >&2
    GITHUB_PROXY="$DEFAULT_GITHUB_PROXY"
    AUTO_PROXY=false
  fi
  download_file "${GITHUB_PROXY}${url}" "$output"
}

# 下载和校验都成功后才替换旧版本，失败时保留原程序和服务。
download_agent() {
  local suffix="${PLATFORM}-${ARCH}${EXTENSION}"
  local filename="luna-agent-$suffix"
  local expected actual
  DOWNLOAD_DIR=$(mktemp -d "./.luna-download.XXXXXXXX")
  trap 'rm -rf -- "$DOWNLOAD_DIR"' EXIT
  if [[ -n "$GITHUB_PROXY" ]]; then
    echo "使用指定的 GitHub 下载代理。"
  fi
  download_release_file SHA256SUMS
  # 改名前的 Release 仅提供旧文件名，仍必须匹配相应的 SHA-256。
  if ! awk -v file="$filename" '$2 == file {found=1} END {exit !found}' "$DOWNLOAD_DIR/SHA256SUMS"; then
    filename="$LEGACY_NAME-$suffix"
  fi
  expected=$(awk -v file="$filename" '$2 == file {print $1}' "$DOWNLOAD_DIR/SHA256SUMS")
  if [[ ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
    echo "发布包缺少 $suffix 的有效 SHA-256 校验值。" >&2
    exit 1
  fi
  echo "下载 LunaProbe Agent..."
  download_release_file "$filename"
  if command -v sha256sum >/dev/null 2>&1; then
    actual=$(sha256sum "$DOWNLOAD_DIR/$filename")
  elif command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 "$DOWNLOAD_DIR/$filename")
  else
    echo "请先安装 sha256sum 或 shasum。" >&2
    exit 1
  fi
  if [[ ! -s "$DOWNLOAD_DIR/$filename" || "${actual%% *}" != "$expected" ]]; then
    echo "下载文件为空或 SHA-256 校验失败，已取消安装。" >&2
    exit 1
  fi
  chmod +x "$DOWNLOAD_DIR/$filename"
  echo "SHA-256 校验通过。"
  DOWNLOADED_AGENT="$DOWNLOAD_DIR/$filename"
}

# --- 安装 Agent ---
do_install() {
  detect_os_arch
  if [[ "$PLATFORM" == linux && -f "$LEGACY_UNIT" ]]; then
    echo "检测到旧版服务，请使用 update 保留配置并迁移，避免重复安装。" >&2
    exit 1
  fi

  # --- 校验必需参数 for install ---
  if [ -z "$SERVER_URL" ]; then
    echo "错误: --server 参数是 'install' 命令所必需的。" >&2
    print_usage
  fi
  if [ -z "$AGENT_TOKEN" ]; then
    echo "错误: --token 参数是 'install' 命令所必需的。" >&2
    print_usage
  fi

  local server_pattern='^https?://[][a-zA-Z0-9.:_/-]+$'
  if [[ ! "$SERVER_URL" =~ $server_pattern ||
        ! "$AGENT_TOKEN" =~ ^[a-zA-Z0-9_.-]+$ ||
        ! "$AGENT_INTERVAL" =~ ^[1-9][0-9]*$ ]]; then
    echo "请检查服务器地址、令牌和上报间隔。" >&2
    exit 1
  fi

  echo "开始安装 ${AGENT_NAME}..."
  echo "服务器地址: ${SERVER_URL}"
  echo "Agent 令牌: **** (已隐藏)"
  echo "心跳间隔: ${AGENT_INTERVAL} 秒"

  if [ "$PLATFORM" = "windows" ]; then
    echo ""
    echo "检测到 Windows 系统。"
    echo "此脚本的自动服务注册功能主要为 Linux 设计。"
    echo "请从以下地址手动下载适用于 Windows 的 ${AGENT_NAME}${EXTENSION}："
    echo "  ${GITHUB_PROXY}${DOWNLOAD_BASE_URL%/download}"
    echo "选择 windows-amd64.exe 或 windows-arm64.exe 结尾的文件，校验后重命名为 luna-agent.exe。"
    echo "下载后，您可以使用以下命令运行 (请替换参数值):"
    echo "  .\\${AGENT_NAME}${EXTENSION} start --server \"${SERVER_URL}\" --token \"<请填入面板令牌>\" --interval \"${AGENT_INTERVAL}\""
    exit 0
  fi

  if [ -z "$ARCH" ]; then
      echo "错误: 无法确定系统架构 ($OS_ARCH) 以进行自动下载。" >&2
      echo "请检查您的系统或手动下载 Agent。" >&2
      exit 1
  fi

  download_agent
  LOCAL_AGENT_DOWNLOAD_PATH="./${AGENT_NAME}${EXTENSION}"
  mv -f "$DOWNLOADED_AGENT" "$LOCAL_AGENT_DOWNLOAD_PATH"

  if [ "$PLATFORM" = "linux" ] && command -v systemctl &> /dev/null; then
    echo "检测到 Linux 系统并支持 systemd。将尝试注册为服务..."
    if [ -z "$SUDO_CMD" ] && [[ $EUID -ne 0 ]]; then
        echo "错误: 需要 sudo 权限来安装 systemd 服务，但 sudo 命令未找到或您不是 root 用户。" >&2
        echo "您可以尝试使用 root 用户运行此脚本，或手动将 ${LOCAL_AGENT_DOWNLOAD_PATH} 移动到 PATH 路径并运行。" >&2
        echo "运行命令: ${LOCAL_AGENT_DOWNLOAD_PATH} start --server \"${SERVER_URL}\" --token \"<请填入面板令牌>\" --interval \"${AGENT_INTERVAL}\""
        exit 1
    fi

    echo "将 Agent 移动到 ${AGENT_INSTALL_PATH}..."
    ${SUDO_CMD} mv "${LOCAL_AGENT_DOWNLOAD_PATH}" "${AGENT_INSTALL_PATH}"
    if [ $? -ne 0 ]; then
        echo "错误: 移动 Agent 到 ${AGENT_INSTALL_PATH} 失败。请检查权限。" >&2
        exit 1
    fi

    echo "创建 systemd 服务文件: ${SERVICE_FILE_PATH}..."
    SERVICE_FILE_CONTENT="[Unit]
Description=LunaProbe Agent
After=network.target

[Service]
Type=simple
ExecStart=${AGENT_INSTALL_PATH} start --server \"${SERVER_URL}\" --token \"${AGENT_TOKEN}\" --interval \"${AGENT_INTERVAL}\"
Restart=on-failure
RestartSec=10
StandardOutput=journal
StandardError=journal
Environment="HOME=/root"
# 考虑为更佳安全性设置 User= 和 Group= (例如创建一个 'luna' 用户)
# User=nobody
# Group=nogroup

[Install]
WantedBy=multi-user.target"

    # Use a temporary file to write content then sudo tee to destination
    TEMP_SERVICE_FILE=$(mktemp)
    echo "${SERVICE_FILE_CONTENT}" > "${TEMP_SERVICE_FILE}"
    ${SUDO_CMD} mkdir -p "$(dirname "${SERVICE_FILE_PATH}")" # Ensure /etc/systemd/system exists
    ${SUDO_CMD} cp "${TEMP_SERVICE_FILE}" "${SERVICE_FILE_PATH}"
    rm "${TEMP_SERVICE_FILE}"
    ${SUDO_CMD} chmod 600 "${SERVICE_FILE_PATH}"


    echo "重新加载 systemd 管理器配置..."
    ${SUDO_CMD} systemctl daemon-reload
    echo "启用 ${SERVICE_NAME} 服务 (开机自启)..."
    ${SUDO_CMD} systemctl enable "${SERVICE_NAME}"
    echo "启动 ${SERVICE_NAME} 服务..."
    ${SUDO_CMD} systemctl start "${SERVICE_NAME}"
    echo ""
    echo "${AGENT_NAME} 已作为 systemd 服务安装并启动。"
    echo "您可以使用以下命令检查服务状态:"
    echo "  sudo systemctl status ${SERVICE_NAME}"
    echo "查看日志:"
    echo "  sudo journalctl -u ${SERVICE_NAME} -f"
  else
    echo "Agent 已下载到 ${LOCAL_AGENT_DOWNLOAD_PATH}"
    if [ "$PLATFORM" = "darwin" ]; then
        echo "在 macOS 上, 您可以这样运行 Agent:"
        echo "  ${LOCAL_AGENT_DOWNLOAD_PATH} start --server \"${SERVER_URL}\" --token \"<请填入面板令牌>\" --interval \"${AGENT_INTERVAL}\""
        echo "要在后台运行, 可以使用 nohup:"
        echo "  nohup ${LOCAL_AGENT_DOWNLOAD_PATH} start --server \"${SERVER_URL}\" --token \"<请填入面板令牌>\" --interval \"${AGENT_INTERVAL}\" > luna-agent.log 2>&1 &"
        echo "或者考虑使用 launchd 创建一个持久化服务。"
    else # Generic Linux without systemd or other OS
        echo "您可以这样运行 Agent:"
        echo "  ${LOCAL_AGENT_DOWNLOAD_PATH} start --server \"${SERVER_URL}\" --token \"<请填入面板令牌>\" --interval \"${AGENT_INTERVAL}\""
    fi
  fi
  echo "安装完成。"
  set_env_vars
}

# 只处理安装脚本管理的服务。逐个识别参数，不执行服务文件中的内容。
prepare_service() {
  # 输出文件位于受保护的临时目录，标准输出只返回是否发生迁移。
  ${SUDO_CMD} awk -v output="$1" -v agent="$AGENT_INSTALL_PATH" -v source_bin="$2" '
    BEGIN { rename_service = (source_bin != agent) }
    function word_length(text) {
      match(text, /^[[:space:]]*([^[:space:]"\\\047]|\\.|"([^"\\]|\\.)*"|\047[^\047]*\047)+/)
      return RLENGTH
    }
    function environment(line,    rest, result, n, token, key, prefix) {
      rest = line
      sub(/^[[:space:]]*Environment[[:space:]]*=[[:space:]]*/, "", rest)
      result = substr(line, 1, length(line) - length(rest))
      while ((n = word_length(rest)) > 0) {
        token = substr(rest, 1, n)
        rest = substr(rest, n + 1)
        key = token
        sub(/^[[:space:]]*["\047]?/, "", key)
        if (key ~ /^(LUNA|XUGOU)_[A-Z0-9_]+=/) {
          prefix = key ~ /^LUNA_/ ? "LUNA" : "XUGOU"
          sub(/^[A-Z]+_/, "", key)
          sub(/=.*/, "", key)
          if (key in seen && seen[key] != prefix) exit 2
          seen[key] = prefix
          if (prefix == "XUGOU") sub(/XUGOU_/, "LUNA_", token)
        }
        result = result token
      }
      if (rest !~ /^[[:space:]]*$/) exit 2
      return result rest
    }
    function migrate(line,    rest, n, token, arg, exe, key, value, current, report, collect, before, after, legacy) {
      if (!rename_service && line !~ /--(report|collect)-interval/) return line
      rest = line
      sub(/^[[:space:]]*ExecStart[[:space:]]*=[[:space:]]*/, "", rest)
      before = substr(line, 1, length(line) - length(rest))
      # 引号内的空格属于同一个参数；保留其他选项的原始引号和转义。
      while ((n = word_length(rest)) > 0) {
        token = substr(rest, 1, n)
        rest = substr(rest, n + 1)
        arg = token
        sub(/^[[:space:]]+/, "", arg)
        if (arg ~ /^"[^"]+"$/ || arg ~ /^\047[^\047]+\047$/)
          arg = substr(arg, 2, length(arg) - 2)
        if (exe == "") {
          exe = arg
          if (exe != source_bin) exit 2
          if (rename_service) token = agent
        }
        if (arg == "--") { rest = token rest; break }
        if (arg ~ /^(--(collect-|report-)?interval|-i)(=|$)/) {
          key = arg
          sub(/=.*/, "", key)
          if (arg == key) {
            if (!match(rest, /^[[:space:]]+[^[:space:]]+/)) exit 2
            value = substr(rest, 1, RLENGTH)
            token = token value
            rest = substr(rest, RLENGTH + 1)
            sub(/^[[:space:]]+/, "", value)
          } else {
            value = substr(arg, length(key) + 2)
          }
          if (value ~ /^"[0-9]+"$/ || value ~ /^\047[0-9]+\047$/)
            value = substr(value, 2, length(value) - 2)
          # Go time.Duration 按纳秒计，秒数必须为正且转换后不能溢出。
          if (value !~ /^[1-9][0-9]*$/ || value + 0 > 9223372036) exit 2
          if (key == "--report-interval") { report = value; legacy = 1; continue }
          if (key == "--collect-interval") { collect = value; legacy = 1; continue }
          current = 1
        } else if (arg ~ /^-i[1-9][0-9]*$/) {
          current = 1
        }
        if (legacy) after = after token
        else before = before token
      }
      if (rest !~ /^[[:space:]]*$/ && rest !~ /^[[:space:]]+--([[:space:]]|$)/) exit 2
      if (exe == "") exit 2
      if (!legacy) return before rest
      changed = 1
      if (!current) before = before " --interval " (report ? report : collect)
      return before after rest
    }
    rename_service && /^[[:space:]]*Description[[:space:]]*=/ {
      gsub(/xugou-agent|[Xx][Uu][Gg][Oo][Uu] Agent/, "LunaProbe Agent")
    }
    rename_service && /^[[:space:]]*EnvironmentFile[[:space:]]*=/ { exit 2 }
    rename_service && /^[[:space:]]*Environment[[:space:]]*=/ {
      $0 = environment($0)
    }
    /^[[:space:]]*ExecStart[[:space:]]*=/ {
      starts++
      original = command = $0
      while (command ~ /\\$/) {
        if ((getline nextLine) <= 0) exit 2
        original = original "\n" nextLine
        sub(/\\$/, " ", command)
        if (nextLine ~ /^[[:space:]]*[#;]/) exit 2
        command = command nextLine
      }
      updated = migrate(command)
      if (rename_service) {
        gsub(/\$XUGOU_/, "$LUNA_", updated)
        gsub(/\$\{XUGOU_/, "${LUNA_", updated)
      }
      print (updated == command ? original : updated) > output
      next
    }
    { print > output }
    END {
      if (rename_service && starts != 1) exit 2
      print (changed ? "yes" : "no")
    }
  ' "$3"
}

# 在同一文件系统中暂存和替换。旧程序、原服务文件一直保留到重启成功。
update_systemd_agent() (
  local unit_dir bin_dir="" changed
  unit_dir=$(${SUDO_CMD} mktemp -d "${SERVICE_FILE_PATH}.update.XXXXXXXX")
  trap '${SUDO_CMD} rm -rf -- "$unit_dir" "$bin_dir"' EXIT
  bin_dir=$(${SUDO_CMD} mktemp -d "${AGENT_INSTALL_PATH}.update.XXXXXXXX")

  if ! changed=$(prepare_service "$unit_dir/new" "$AGENT_INSTALL_PATH" "$SERVICE_FILE_PATH"); then
    echo "无法安全迁移 ${SERVICE_NAME} 的启动参数，请检查 ExecStart 并手动设置 --interval。原程序未替换。" >&2
    exit 1
  fi
  if [[ "$changed" == yes ]]; then
    if [[ -L "$SERVICE_FILE_PATH" ]]; then
      echo "服务文件是符号链接，请手动迁移 --interval 后再更新。" >&2
      exit 1
    fi
    ${SUDO_CMD} chmod 600 "$unit_dir/new"
    ${SUDO_CMD} cp -p "$SERVICE_FILE_PATH" "$unit_dir/old"
  fi
  ${SUDO_CMD} install -m 0755 "$DOWNLOADED_AGENT" "$bin_dir/new"
  ${SUDO_CMD} ln "$AGENT_INSTALL_PATH" "$bin_dir/old"
  ${SUDO_CMD} mv -f "$bin_dir/new" "$AGENT_INSTALL_PATH"

  if [[ "$changed" == yes ]]; then
    if ! ${SUDO_CMD} mv -f "$unit_dir/new" "$SERVICE_FILE_PATH"; then
      ${SUDO_CMD} mv -f "$bin_dir/old" "$AGENT_INSTALL_PATH"
      exit 1
    fi
  fi

  if { [[ "$changed" == no ]] || ${SUDO_CMD} systemctl daemon-reload; } &&
     ${SUDO_CMD} systemctl restart "$SERVICE_NAME" &&
     ${SUDO_CMD} systemctl is-active --quiet "$SERVICE_NAME"; then
    if [[ "$changed" == yes ]]; then
      echo "已将旧间隔参数迁移为 --interval。"
    fi
    echo "已更新并重启 ${SERVICE_NAME}。"
    echo "更新完成。"
    exit 0
  fi

  echo "服务重启失败，正在恢复原程序和配置。" >&2
  ${SUDO_CMD} mv -f "$bin_dir/old" "$AGENT_INSTALL_PATH"
  if [[ "$changed" == yes ]]; then
    ${SUDO_CMD} mv -f "$unit_dir/old" "$SERVICE_FILE_PATH"
    ${SUDO_CMD} systemctl daemon-reload
  fi
  ${SUDO_CMD} systemctl restart "$SERVICE_NAME"
  exit 1
)

# 由 migrate_legacy_service 的 EXIT trap 调用。恢复失败时保留暂存目录供人工检查。
finish_migration() {
  if [[ -n "$profile_tmp" ]]; then rm -f -- "$profile_tmp"; fi
  if [[ "$committed" != yes ]]; then
    if [[ "$switched" == yes ]]; then
      echo "迁移失败，正在恢复原服务。" >&2
      ${SUDO_CMD} systemctl stop "$SERVICE_NAME" || return 1
      if [[ "$new_enabled" == yes ]]; then
        ${SUDO_CMD} systemctl disable --quiet $runtime "$SERVICE_NAME" || return 1
      fi
      if ${SUDO_CMD} test -f "$bin_dir/old"; then
        ${SUDO_CMD} mv "$bin_dir/old" "$LEGACY_BINARY" || return 1
      fi
      if ${SUDO_CMD} test -f "$unit_dir/old"; then
        ${SUDO_CMD} mv "$unit_dir/old" "$LEGACY_UNIT" || return 1
      fi
    fi
    if [[ "$installed_bin" == yes ]]; then ${SUDO_CMD} rm -f "$AGENT_INSTALL_PATH"; fi
    if [[ "$installed_unit" == yes ]]; then
      ${SUDO_CMD} rm -f "$SERVICE_FILE_PATH"
      ${SUDO_CMD} systemctl daemon-reload || return 1
    fi
    if [[ "$switched" == yes ]]; then
      if [[ "$old_disabled" == yes ]]; then
        ${SUDO_CMD} systemctl enable --quiet $runtime "$LEGACY_SERVICE" || return 1
      fi
      if [[ "$state" == active ]]; then
        ${SUDO_CMD} systemctl start "$LEGACY_SERVICE" || return 1
      fi
    fi
  fi
  ${SUDO_CMD} rm -rf -- "$unit_dir" "$bin_dir"
}

# 只迁移安装用户当前配置文件里的 Agent 变量，绝不执行或打印文件内容。
prepare_profile() {
  awk '
    /^[[:space:]]*(export[[:space:]]+)?(XUGOU|LUNA)_[A-Z0-9_]+=/ {
      name = $0
      sub(/=.*/, "", name)
      sub(/^[[:space:]]*(export[[:space:]]+)?/, "", name)
      prefix = name ~ /^XUGOU_/ ? "old" : "new"
      sub(/^[A-Z]+_/, "", name)
      if (name in seen && seen[name] != prefix) exit 2
      seen[name] = prefix
      if (prefix == "old") sub(/XUGOU_/, "LUNA_")
    }
    { print }
  ' "$1" > "$2"
}

# 旧服务、旧程序一直保留到新服务通过启动检查，出错时按原状态恢复。
migrate_legacy_service() (
  local enabled state dropins unit_dir bin_dir="" profile profile_tmp=""
  local switched=no installed_unit=no installed_bin=no committed=no
  local runtime="" new_enabled=no old_disabled=no
  if [[ -e "$SERVICE_FILE_PATH" || -L "$SERVICE_FILE_PATH" ||
        -e "$AGENT_INSTALL_PATH" || -L "$AGENT_INSTALL_PATH" ]] ||
     ${SUDO_CMD} systemctl cat "$SERVICE_NAME" >/dev/null 2>&1; then
    echo "已存在 LunaProbe 服务或程序。请先确认两套安装，未覆盖任何文件。" >&2
    exit 1
  fi
  if [[ -L "$LEGACY_UNIT" || -L "$LEGACY_BINARY" || ! -f "$LEGACY_BINARY" ]]; then
    echo "无法确认旧版服务或程序路径，已取消迁移。" >&2
    exit 1
  fi
  dropins=$(${SUDO_CMD} systemctl show "$LEGACY_SERVICE" --property=DropInPaths --value) || exit 1
  if [[ -n "$dropins" || -d "$SERVICE_FILE_PATH.d" ]]; then
    echo "检测到 systemd 覆盖配置，请先手动合并，已取消迁移。" >&2
    exit 1
  fi
  enabled=$(${SUDO_CMD} systemctl is-enabled "$LEGACY_SERVICE") || true
  case "$enabled" in
    enabled|disabled) ;;
    enabled-runtime) runtime=--runtime ;;
    *) echo "旧服务的自启状态无法安全迁移，已取消更新。" >&2; exit 1 ;;
  esac
  state=$(${SUDO_CMD} systemctl is-active "$LEGACY_SERVICE") || true
  case "$state" in
    active|inactive|failed) ;;
    *) echo "旧服务状态不稳定，请稍后重试。" >&2; exit 1 ;;
  esac

  unit_dir=$(${SUDO_CMD} mktemp -d "$SERVICE_FILE_PATH.update.XXXXXXXX") || exit 1
  trap 'finish_migration || echo "恢复未完成，请检查服务状态及暂存目录：$unit_dir $bin_dir" >&2' EXIT
  bin_dir=$(${SUDO_CMD} mktemp -d "$AGENT_INSTALL_PATH.update.XXXXXXXX") || exit 1
  if ! prepare_service "$unit_dir/new" "$LEGACY_BINARY" "$LEGACY_UNIT" >/dev/null; then
    echo "旧服务的启动命令或环境配置无法安全迁移，原服务未改动。" >&2
    exit 1
  fi
  ${SUDO_CMD} chmod 600 "$unit_dir/new" || exit 1
  ${SUDO_CMD} install -m 0755 "$DOWNLOADED_AGENT" "$bin_dir/new" || exit 1

  profile=$(detect_shell_rc)
  if [[ -f "$profile" ]] && grep -Eq '^[[:space:]]*(export[[:space:]]+)?XUGOU_[A-Z0-9_]+=' "$profile"; then
    if [[ -L "$profile" ]]; then
      echo "Shell 配置文件是符号链接，请先手动迁移旧环境变量。" >&2
      exit 1
    fi
    profile_tmp=$(mktemp "$profile.XXXXXXXX") || exit 1
    if ! prepare_profile "$profile" "$profile_tmp"; then
      echo "Shell 配置中存在变量冲突或读取错误，原服务未改动。" >&2
      exit 1
    fi
  fi

  # 创建新文件时不覆盖并发出现的同名文件。
  ${SUDO_CMD} ln "$bin_dir/new" "$AGENT_INSTALL_PATH" || exit 1
  installed_bin=yes
  ${SUDO_CMD} ln "$unit_dir/new" "$SERVICE_FILE_PATH" || exit 1
  installed_unit=yes
  ${SUDO_CMD} systemctl daemon-reload || exit 1
  ${SUDO_CMD} systemctl stop "$LEGACY_SERVICE" || exit 1
  switched=yes
  ${SUDO_CMD} systemctl start "$SERVICE_NAME" || exit 1
  ${SUDO_CMD} systemctl is-active --quiet "$SERVICE_NAME" || exit 1
  if [[ "$enabled" != disabled ]]; then
    ${SUDO_CMD} systemctl enable --quiet $runtime "$SERVICE_NAME" || exit 1
    new_enabled=yes
    ${SUDO_CMD} systemctl disable --quiet $runtime "$LEGACY_SERVICE" || exit 1
    old_disabled=yes
  fi

  ${SUDO_CMD} mv "$LEGACY_UNIT" "$unit_dir/old" || exit 1
  ${SUDO_CMD} mv "$LEGACY_BINARY" "$bin_dir/old" || exit 1
  ${SUDO_CMD} systemctl daemon-reload || exit 1
  ${SUDO_CMD} systemctl is-active --quiet "$SERVICE_NAME" || exit 1
  if [[ -n "$profile_tmp" ]]; then
    mv "$profile_tmp" "$profile" || exit 1
  fi
  committed=yes
  echo "已迁移配置并启动 ${SERVICE_NAME}。"
)

# --- 更新 Agent ---
do_update() {
  detect_os_arch
  echo "开始更新 LunaProbe Agent..."
  if [[ "$PLATFORM" == linux && -f "$LEGACY_UNIT" ]]; then
    echo "检测到旧版服务，准备迁移配置..."
  fi
  download_agent

  if [[ "$PLATFORM" == linux && -f "$LEGACY_UNIT" ]]; then
    if [[ "${DOWNLOADED_AGENT##*/}" != luna-agent-* ]]; then
      echo "当前发布包不是 LunaProbe Agent，已取消迁移。" >&2
      exit 1
    fi
    migrate_legacy_service || return 1
  elif [[ "$PLATFORM" == linux && -f "$SERVICE_FILE_PATH" ]]; then
    if ! command -v systemctl &> /dev/null || [[ ! -f "$AGENT_INSTALL_PATH" ]]; then
      echo "找不到 systemctl 或已安装的 Agent，请检查原服务的安装路径。" >&2
      exit 1
    fi

    update_systemd_agent
    return
  else
    local target="./${AGENT_NAME}${EXTENSION}"
    mv -f "$DOWNLOADED_AGENT" "$target"
    echo "程序已更新至 ${target}，请使用原启动参数或配置文件手动重启。"
  fi
  echo "更新完成。"
}

# --- 卸载 Agent ---
do_uninstall() {
  detect_os_arch # Needed to know if we are on Linux for service removal
  if [[ "$PLATFORM" == linux && ! -f "$SERVICE_FILE_PATH" && -f "$LEGACY_UNIT" ]]; then
    AGENT_NAME="$LEGACY_NAME"
    SERVICE_NAME="$LEGACY_SERVICE"
    SERVICE_FILE_PATH="$LEGACY_UNIT"
    AGENT_INSTALL_PATH="$LEGACY_BINARY"
  fi

  echo "开始卸载 ${AGENT_NAME}..."

  if [ "$PLATFORM" = "linux" ] && command -v systemctl &> /dev/null; then
    echo "检测到 Linux 系统并支持 systemd。将尝试移除服务..."
    if [ -z "$SUDO_CMD" ] && [[ $EUID -ne 0 ]]; then
        echo "警告: 需要 sudo 权限来移除 systemd 服务，但 sudo 命令未找到或您不是 root 用户。" >&2
        echo "将仅尝试删除本地文件 (如果存在于当前目录)。" >&2
    else
        if ${SUDO_CMD} systemctl list-unit-files | grep -q "${SERVICE_NAME}"; then
            echo "停止 ${SERVICE_NAME} 服务..."
            ${SUDO_CMD} systemctl stop "${SERVICE_NAME}" || echo "服务可能未在运行。"
            echo "禁用 ${SERVICE_NAME} 服务 (取消开机自启)..."
            ${SUDO_CMD} systemctl disable "${SERVICE_NAME}" || echo "服务可能未启用。"
            echo "删除 systemd 服务文件: ${SERVICE_FILE_PATH}..."
            ${SUDO_CMD} rm -f "${SERVICE_FILE_PATH}"
            echo "重新加载 systemd 管理器配置..."
            ${SUDO_CMD} systemctl daemon-reload
            echo "systemd 服务相关内容已移除。"
        else
            echo "${SERVICE_NAME} 服务未找到或未注册。"
        fi

        if [ -f "${AGENT_INSTALL_PATH}" ]; then
            echo "删除 Agent 二进制文件: ${AGENT_INSTALL_PATH}..."
            ${SUDO_CMD} rm -f "${AGENT_INSTALL_PATH}"
        else
            echo "Agent 二进制文件 ${AGENT_INSTALL_PATH} 未找到。"
        fi
    fi
  elif [ "$PLATFORM" = "darwin" ]; then
    echo "在 macOS 上, 请手动卸载:"
    echo "1. 找到并终止正在运行的 ${AGENT_NAME} 进程 (例如使用 'pkill ${AGENT_NAME}' 或 活动监视器)."
    echo "2. 删除 ${AGENT_NAME} 二进制文件 (通常在您下载或运行它的目录中)."
    echo "3. 如果您配置了 launchd 服务, 请手动移除它。"
  elif [ "$PLATFORM" = "windows" ]; then
    echo "在 Windows 上, 请手动卸载:"
    echo "1. 找到并终止正在运行的 ${AGENT_NAME}${EXTENSION} 进程 (例如使用 任务管理器)."
    echo "2. 删除 ${AGENT_NAME}${EXTENSION} 可执行文件。"
  else
    echo "卸载步骤取决于您的安装方式。"
  fi

  # Attempt to remove local agent file if it exists (e.g. from a non-service install)
  LOCAL_AGENT_DOWNLOAD_PATH="./${AGENT_NAME}${EXTENSION}"
  if [ -f "${LOCAL_AGENT_DOWNLOAD_PATH}" ]; then
      echo "删除本地 Agent 文件 (如果存在): ${LOCAL_AGENT_DOWNLOAD_PATH}..."
      rm -f "${LOCAL_AGENT_DOWNLOAD_PATH}"
  fi

  echo "卸载过程完成。"
}

# --- 主逻辑 ---
# 允许回归测试只加载函数；直接运行或通过 bash -s 读取时正常执行。
[[ "${BASH_SOURCE[0]:-$0}" == "$0" ]] || return 0
SUBCOMMAND="install" # Default subcommand

# Check for subcommand as the first argument
if [[ "$1" == "install" || "$1" == "uninstall" || "$1" == "help" || "$1" == "update" ]]; then
  SUBCOMMAND="$1"
  shift
elif [[ "$1" == -* ]]; then # If first arg is an option, assume 'install'
  SUBCOMMAND="install"
else # If first arg is not a known command or an option, show usage
  if [ -n "$1" ]; then # If there's an argument but it's not recognized
    echo "错误: 未知命令或参数 '$1'" >&2
  fi
  print_usage
fi

# 安装和更新共用下载参数，服务端地址和令牌仅限安装时传入。
while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) print_usage 0 ;;
  esac
  if [[ -z "${2:-}" || "$2" == --* ]]; then
    echo "错误: 参数 $1 缺少值。" >&2
    exit 1
  fi
  case "$SUBCOMMAND:$1" in
    install:--server) SERVER_URL="$2" ;;
    install:--token) AGENT_TOKEN="$2" ;;
    install:--interval) AGENT_INTERVAL="$2" ;;
    install:--github-proxy|update:--github-proxy)
      if [[ -n "$GITHUB_PROXY" || "$AUTO_PROXY" == true ]]; then
        echo "错误: --github-proxy 只能指定一次。" >&2
        exit 1
      fi
      if [[ "$2" == auto ]]; then
        AUTO_PROXY=true
      elif [[ "$2" =~ ^https?://[^/[:space:]@?#]+(/[^[:space:]?#]*)?$ ]]; then
        GITHUB_PROXY="$2"
        while [[ "$GITHUB_PROXY" == */ ]]; do
          GITHUB_PROXY="${GITHUB_PROXY%/}"
        done
        GITHUB_PROXY="$GITHUB_PROXY/"
      else
        echo "错误: --github-proxy 请使用可信的 HTTP(S) 代理前缀或 auto。" >&2
        exit 1
      fi
      ;;
    *)
      echo "错误: $SUBCOMMAND 不支持参数 $1。" >&2
      exit 1
      ;;
  esac
  shift 2
done

# Execute command
case "$SUBCOMMAND" in
  install)
    do_install
    ;;
  update)
    do_update
    ;;
  uninstall)
    do_uninstall
    ;;
  help)
    print_usage 0
    ;;
  *) # Should have been caught earlier, but as a fallback
    echo "错误: 未知子命令 '$SUBCOMMAND'" >&2
    print_usage
    ;;
esac

exit 0
