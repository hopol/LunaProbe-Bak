#!/usr/bin/env bash
# 在临时目录中模拟 systemd 服务切换，绝不读取或操作宿主机服务。
set -eu
source "$(dirname "$0")/../install-agent.sh"
SUDO_CMD=""
OS_TYPE=Linux
OS_ARCH=x86_64
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT

download_agent() {
  printf 'new program\n' > "$DOWNLOADED_AGENT"
}

systemctl() {
  local action="$1" unit="${!#}"
  printf '%s\n' "$*" >> "$HOME/events"
  if [[ "$fail_action" == late && "$action" == daemon-reload && ! -f "$LEGACY_UNIT" ]]; then
    return 1
  fi
  if [[ "$action" == "$fail_action" && "$unit" == "$fail_unit" && ! -f "$HOME/failed" ]]; then
    touch "$HOME/failed"
    return 1
  fi
  case "$action" in
    cat) [[ -f "$HOME/$unit" ]] ;;
    show) echo "$mock_dropins" ;;
    is-enabled)
      if [[ -e "$HOME/$unit.enabled" ]]; then echo enabled
      else echo disabled; return 1; fi ;;
    is-active)
      if [[ -e "$HOME/$unit.active" ]]; then echo active
      else echo inactive; return 3; fi ;;
    enable) touch "$HOME/$unit.enabled" ;;
    disable) rm -f "$HOME/$unit.enabled" ;;
    start|restart)
      [[ -f "$HOME/$unit" ]] || return 1
      if [[ "$unit" == "$SERVICE_NAME" && -f "$HOME/$LEGACY_SERVICE.active" ]]; then
        echo "both services running" >&2
        return 1
      fi
      touch "$HOME/$unit.active" ;;
    stop) rm -f "$HOME/$unit.active" ;;
    daemon-reload) ;;
    *) echo "Unexpected systemctl command: $*" >&2; exit 1 ;;
  esac
}

prepare() {
  HOME=$(mktemp -d "$work/case.XXXXXXXX")
  export HOME
  AGENT_INSTALL_PATH="$HOME/$AGENT_NAME"
  SERVICE_FILE_PATH="$HOME/$SERVICE_NAME"
  LEGACY_BINARY="$HOME/$LEGACY_NAME"
  LEGACY_UNIT="$HOME/$LEGACY_SERVICE"
  DOWNLOADED_AGENT="$HOME/luna-agent-linux-amd64"
  fail_action=""
  fail_unit=""
  mock_dropins=""
  printf 'old program\n' > "$LEGACY_BINARY"
  printf '%s\n' '[Unit]' 'Description=xugou-agent' '[Service]' \
    'Environment="XUGOU_SERVER=https://monitor.example.com" "XUGOU_TOKEN=private-XUGOU_value"' \
    "ExecStart=$LEGACY_BINARY start --server \$XUGOU_SERVER --token \${XUGOU_TOKEN} --collect-interval 10 --report-interval 300" \
    'Restart=on-failure' '[Install]' 'WantedBy=multi-user.target' > "$LEGACY_UNIT"
  printf '%s\n' 'export XUGOU_TOKEN="private-XUGOU_value"' 'export XUGOU_SERVER="https://monitor.example.com"' \
    'export OTHER="do not edit"' > "$HOME/.bashrc"
  cp "$LEGACY_UNIT" "$HOME/unit.orig"
  cp "$HOME/.bashrc" "$HOME/profile.orig"
  touch "$HOME/$LEGACY_SERVICE.active" "$HOME/$LEGACY_SERVICE.enabled"
}

check_rollback() {
  if do_update > "$HOME/output" 2>&1; then echo "Unexpected success" >&2; exit 1; fi
  if grep -Eq '更新完成|private-' "$HOME/output"; then exit 1; fi
  cmp "$HOME/unit.orig" "$LEGACY_UNIT"
  cmp "$HOME/profile.orig" "$HOME/.bashrc"
  printf 'old program\n' | cmp - "$LEGACY_BINARY"
  [[ -f "$HOME/$LEGACY_SERVICE.active" && -f "$HOME/$LEGACY_SERVICE.enabled" ]]
  [[ ! -e "$AGENT_INSTALL_PATH" && ! -e "$SERVICE_FILE_PATH" ]]
  [[ ! -e "$HOME/$SERVICE_NAME.active" && ! -e "$HOME/$SERVICE_NAME.enabled" ]]
}

for enabled in yes no; do
  prepare
  if [[ "$enabled" == no ]]; then rm "$HOME/$LEGACY_SERVICE.enabled"; fi
  do_update > "$HOME/output"
  if grep -Eq 'xugou|private-' "$HOME/output"; then exit 1; fi
  [[ ! -e "$LEGACY_UNIT" && ! -e "$LEGACY_BINARY" ]]
  [[ ! -e "$HOME/$LEGACY_SERVICE.active" && ! -e "$HOME/$LEGACY_SERVICE.enabled" ]]
  [[ -f "$HOME/$SERVICE_NAME.active" ]]
  if [[ "$enabled" == yes ]]; then [[ -f "$HOME/$SERVICE_NAME.enabled" ]]
  else [[ ! -e "$HOME/$SERVICE_NAME.enabled" ]]; fi
  cmp "$DOWNLOADED_AGENT" "$AGENT_INSTALL_PATH"
  grep -Fxq 'Description=LunaProbe Agent' "$SERVICE_FILE_PATH"
  grep -Fxq 'Environment="LUNA_SERVER=https://monitor.example.com" "LUNA_TOKEN=private-XUGOU_value"' "$SERVICE_FILE_PATH"
  grep -Fxq "ExecStart=$AGENT_INSTALL_PATH start --server \$LUNA_SERVER --token \${LUNA_TOKEN} --interval 300" "$SERVICE_FILE_PATH"
  sed 's/^export XUGOU_/export LUNA_/' "$HOME/profile.orig" | cmp - "$HOME/.bashrc"
  cp "$SERVICE_FILE_PATH" "$HOME/unit.new"
  do_update > "$HOME/output"
  cmp "$SERVICE_FILE_PATH" "$HOME/unit.new"
done

for action in start enable is-active late; do
  prepare
  fail_action="$action"
  fail_unit="$SERVICE_NAME"
  check_rollback
done

prepare
fail_action=disable
fail_unit="$LEGACY_SERVICE"
check_rollback

prepare
mock_dropins=/etc/systemd/system/custom.conf
check_rollback

prepare
printf 'export LUNA_TOKEN="conflicting-value"\n' >> "$HOME/.bashrc"
cp "$HOME/.bashrc" "$HOME/profile.orig"
check_rollback

prepare
printf 'Environment="LUNA_TOKEN=conflicting-value"\n' >> "$LEGACY_UNIT"
cp "$LEGACY_UNIT" "$HOME/unit.orig"
check_rollback

prepare
printf 'other unit\n' > "$AGENT_INSTALL_PATH"
if do_update > "$HOME/output" 2>&1; then exit 1; fi
printf 'other unit\n' | cmp - "$AGENT_INSTALL_PATH"
cmp "$LEGACY_UNIT" "$HOME/unit.orig"

prepare
printf 'other unit\n' > "$SERVICE_FILE_PATH"
if do_update > "$HOME/output" 2>&1; then exit 1; fi
printf 'other unit\n' | cmp - "$SERVICE_FILE_PATH"
cmp "$LEGACY_UNIT" "$HOME/unit.orig"
echo 'Agent service migration tests passed.'
