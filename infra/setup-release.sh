#!/usr/bin/env bash
# One-time setup from a trusted Mac with a verified Lightsail known_hosts entry.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
host=${1:?Pass the Lightsail IPv4 address}
identity=${2:?Pass the local Lightsail SSH identity path}
[[ $host =~ ^[0-9.]+$ && -f $identity ]]
repo=tohoporomorongo/roletrail
remote() {
  ssh -T -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o BatchMode=yes \
    -i "$identity" "ubuntu@$host" "$@"
}
# Refuse to put credentials into a deployment environment open to feature branches.
policy="repos/$repo/environments/production/deployment-branch-policies"
[[ $(gh api "$policy" --jq '.branch_policies[] | [.type, .name] | join(":")') == branch:main ]]
existing=$(gh secret list --repo "$repo" --env production --json name --jq '.[].name')
if grep -Eq '^ROLETRAIL_(KNOWN_HOST|DEPLOY_KEY)$' <<< "$existing"; then
  echo "Production secrets already exist. Rotate them explicitly." >&2
  exit 1
fi
key=$(remote 'set -eu
  test -f ~/roletrail/.env.personal
  test -f ~/roletrail/compose.personal.yaml
  if grep -q "roletrail-actions$" ~/.ssh/authorized_keys; then exit 1; fi
  cut -d" " -f1,2 /etc/ssh/ssh_host_ed25519_key.pub')
[[ $key == ssh-ed25519\ * ]]
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
ssh-keygen -q -t ed25519 -N '' -C roletrail-actions -f "$tmp/action"
# Expand the temporary path on the host.
# shellcheck disable=SC2016
remote 'set -eu
  tmp=$(mktemp)
  cat > "$tmp"
  bash -n "$tmp"
  sudo install -o root -g root -m 0755 "$tmp" /usr/local/sbin/roletrail-release
  rm -f "$tmp"' < infra/release.sh
printf '%s %s\n' "$host" "$key" | gh secret set ROLETRAIL_KNOWN_HOST --repo "$repo" --env production
gh secret set ROLETRAIL_DEPLOY_KEY --repo "$repo" --env production < "$tmp/action"
printf 'restrict,command="sudo -n /usr/local/sbin/roletrail-release" %s\n' "$(cat "$tmp/action.pub")" |
  remote 'set -eu; umask 077; cat >> ~/.ssh/authorized_keys'
echo "Production key installed."
