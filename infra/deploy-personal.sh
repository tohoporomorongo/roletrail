#!/usr/bin/env bash
# First installation only. Build on the Linux host and keep secrets there.
set -euo pipefail
cd "$(dirname "$0")/.."

target=${1:-}
port=${2:-22}
if [[ ! $target =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*@[a-zA-Z0-9][a-zA-Z0-9_.-]*$ || ! $port =~ ^[1-9][0-9]{0,4}$ ]] || (( port > 65535 )); then
  echo "Usage: bash infra/deploy-personal.sh user@host [port]" >&2
  exit 2
fi

remote() {
  ssh -o ConnectTimeout=15 -p "$port" "$target" "$@"
}

remote 'set -eu
  test "$(uname -s)" = Linux
  for tool in bash openssl sha256sum tar; do command -v "$tool" >/dev/null; done
  docker info >/dev/null
  docker compose version
  if test -e "$HOME/roletrail" || test -L "$HOME/roletrail"; then
    echo "Existing directory. No changes made." >&2
    exit 1
  fi
  test -z "$(docker volume ls -q --filter label=com.docker.compose.project=roletrail-personal)"
  test -z "$(docker ps -aq --filter label=com.docker.compose.project=roletrail-personal)"'

bash infra/package-personal.sh
archive=.artifacts/roletrail-personal.tar.gz
checksum=$(shasum -a 256 "$archive" | cut -d' ' -f1)
remote "set -eu; umask 077; mkdir ~/roletrail; cd ~/roletrail
  cat > release.tar.gz
  echo '$checksum  release.tar.gz' | sha256sum -c -
  umask 022
  tar -xzf release.tar.gz" < "$archive"

ssh -t -o ConnectTimeout=15 -p "$port" "$target" 'cd ~/roletrail && bash infra/personal.sh init && bash infra/personal.sh up && bash infra/personal.sh owner && bash infra/personal.sh monitor && bash infra/personal.sh status'
printf 'ssh -N -o ExitOnForwardFailure=yes -p %s -L 127.0.0.1:3030:127.0.0.1:3030 -L 127.0.0.1:3031:127.0.0.1:3031 %s\n' "$port" "$target"
