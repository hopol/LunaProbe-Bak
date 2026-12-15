#!/usr/bin/env bash
# 通过 bash -s 验证命令行参数和下载地址，不访问公网或操作系统服务。
set -eu
script="$(cd "$(dirname "$0")/.." && pwd)/install-agent.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export HOME="$work"
cd "$work"

base=https://github.com/MarSeventh/LunaProbe/releases/latest/download
proxy=https://mirror.example.com/github/
default_proxy=https://gh-proxy.com/
binary=luna-agent-darwin-arm64
printf 'verified agent\n' > "$binary"
if command -v sha256sum >/dev/null; then
  sha256sum "$binary" > SHA256SUMS
else
  shasum -a 256 "$binary" > SHA256SUMS
fi

uname() {
  if [[ "$1" == -s ]]; then echo Darwin; else echo arm64; fi
}

curl() {
  local url="${!#}"
  local file="${url##*/}"
  printf '%s\n' "$url" >> requests
  if [[ "$url" == "$fail_url" ]]; then return 28; fi
  while [[ "$1" != -o ]]; do shift; done
  if [[ "$corrupt" == yes && "$file" != SHA256SUMS ]]; then
    printf 'corrupt\n' > "$2"
  else
    cp "$file" "$2"
  fi
}
export -f uname curl
export fail_url="" corrupt=no

run() {
  : > requests
  bash -s -- "$@" < "$script"
}

check_download() {
  local prefix="$1"
  printf '%s\n' "$prefix$base/SHA256SUMS" "$prefix$base/$binary" | cmp - requests
  cmp "$binary" luna-agent
}

run update
check_download ""
run install --token test-only --server https://monitor.example.com --github-proxy "$proxy"
check_download "$proxy"
run update --github-proxy "${proxy%/}"
check_download "$proxy"
run update --github-proxy auto
check_download ""

fail_url="$base/SHA256SUMS"
run update --github-proxy auto
printf '%s\n' "$fail_url" "$default_proxy$base/SHA256SUMS" "$default_proxy$base/$binary" | cmp - requests
fail_url="$base/$binary"
run update --github-proxy auto
printf '%s\n' "$base/SHA256SUMS" "$fail_url" "$default_proxy$base/$binary" | cmp - requests

printf 'old agent\n' > luna-agent
fail_url="$proxy$base/$binary"
if run update --github-proxy "$proxy"; then exit 1; fi
printf '%s\n' "$proxy$base/SHA256SUMS" "$fail_url" | cmp - requests
fail_url=""
corrupt=yes
if run update --github-proxy auto; then exit 1; fi
printf '%s\n' "$base/SHA256SUMS" "$base/$binary" | cmp - requests
printf 'old agent\n' | cmp - luna-agent

if run update --github-proxy; then exit 1; fi
[[ ! -s requests ]]
if run update --github-proxy invalid; then exit 1; fi
[[ ! -s requests ]]
echo 'Agent proxy tests passed.'
