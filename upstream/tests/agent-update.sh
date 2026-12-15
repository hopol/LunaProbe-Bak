#!/usr/bin/env bash
# 用临时目录和模拟的 systemctl 测试实际更新函数，不访问网络或系统服务。
set -eu
script="$(dirname "$0")/../install-agent.sh"
source "$script"
SUDO_CMD=""
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
DOWNLOADED_AGENT="$work/new-agent"
printf 'new program\n' > "$DOWNLOADED_AGENT"

systemctl() {
  echo "$*" >> "$work/events"
  if [[ "$1" == restart && -f "$work/fail-once" ]]; then
    rm "$work/fail-once"
    return 1
  fi
}

write_unit() {
  printf '%s\n' '[Service]' '# --report-interval 45' \
    "ExecStart=$AGENT_INSTALL_PATH start --token \"test-only\" $1" \
    'Environment="NOTE=--collect-interval 10"'
}

prepare() {
  : > "$work/events"
  printf 'old program\n' > "$AGENT_INSTALL_PATH"
  write_unit "$1" > "$SERVICE_FILE_PATH"
}

check_upgrade() {
  prepare "$1"
  update_systemd_agent
  cmp "$DOWNLOADED_AGENT" "$AGENT_INSTALL_PATH"
  write_unit "$2" | cmp - "$SERVICE_FILE_PATH"
  grep -qx 'daemon-reload' "$work/events"

  # 再次更新不得重复写入间隔、重载服务或泄露参数。
  : > "$work/events"
  update_systemd_agent
  write_unit "$2" | cmp - "$SERVICE_FILE_PATH"
  if grep -qx 'daemon-reload' "$work/events"; then exit 1; fi
}

check_failure() {
  prepare "$1"
  if [[ "$2" == restart ]]; then touch "$work/fail-once"; fi
  if update_systemd_agent; then exit 1; fi
  printf 'old program\n' | cmp - "$AGENT_INSTALL_PATH"
  write_unit "$1" | cmp - "$SERVICE_FILE_PATH"
  if [[ "$2" == restart ]]; then
    [[ $(grep -c '^restart ' "$work/events") == 2 ]]
  else
    [[ ! -s "$work/events" ]]
  fi
}

for name in xugou-agent luna-agent; do
  SERVICE_NAME="$name.service"
  SERVICE_FILE_PATH="$work/$SERVICE_NAME"
  AGENT_INSTALL_PATH="$work/$name"
  check_upgrade '--collect-interval 10 --report-interval "300"' '--interval 300'
  check_upgrade "--report-interval=120 --collect-interval '20'" '--interval 120'
  check_upgrade '--collect-interval=15 --proxy "http://proxy.example"' '--interval 15 --proxy "http://proxy.example"'
  check_upgrade '--report-interval 90 --interval=300' '--interval=300'
  check_upgrade '"--report-interval=300" --collect-interval=30' '--interval 300'
  check_upgrade '--config "/tmp/my --report-interval file" --report-interval 300' '--config "/tmp/my --report-interval file" --interval 300'
  check_upgrade '-i 300 --collect-interval 10' '-i 300'
  check_upgrade $'--collect-interval 30 \\\n --report-interval 300' '--interval 300'
  check_failure '--report-interval 0' parse
  check_failure '--report-interval ${INTERVAL}' parse
  check_failure '--collect-interval 10 --report-interval' parse
  check_failure '--collect-interval 10 --report-interval 300' restart
done
echo 'Agent upgrade tests passed.'
