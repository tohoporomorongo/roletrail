#!/usr/bin/env bash
# Exercise the release control flow without Docker, network access or real keys.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
sed -e 's|^cd /home/ubuntu/roletrail$|cd .|' \
    -e 's|/run/lock/roletrail-release.lock|release.lock|' infra/release.sh > "$tmp/run.sh"
export REV=0123456789012345678901234567890123456789
cd "$tmp"
mkdir infra
cat > infra/personal.sh <<'SH'
echo "$1" >> events
[[ $FAIL != backup ]]
SH
flock() { return 0; }
gh() {
  case "$1" in
    api) [[ $FAIL == stale ]] || echo "$REV" ;;
    attestation) [[ $FAIL != provenance && "$*" == *"@sha256:"* && "$*" == *"--source-digest $REV"* ]] ;;
    *) return 1 ;;
  esac
}
docker() {
  echo "$*" >> events
  case "$*" in
    *" login "*) cat >/dev/null ;;
    "inspect "*) echo "old-${*: -1}" ;;
    "image inspect "*revision*) echo "$REV" ;;
    "image inspect "*) echo new ;;
    "run "*) echo "SELECT 1;" ;;
    *" psql "*) [[ $FAIL != schema ]] ;;
    *" pull "*) [[ $FAIL != pull ]] ;;
  esac
}
curl() {
  if [[ $FAIL == health && ! -f retried ]]; then
    touch retried
    return 1
  fi
  echo '<title>Roletrail</title>'
}
export -f gh docker curl flock
digest="sha256:$(printf "%064d" 1)"
for scenario in ok stale provenance malformed pull backup schema health invalid; do
  : > events
  revision=$REV
  if [[ $scenario == invalid ]]; then revision='bad-input'; fi
  api_digest=$digest
  if [[ $scenario == malformed ]]; then api_digest=latest; fi
  if printf '%s\n' v2 "$revision" actor dummy "$api_digest" "$digest" | FAIL=$scenario bash run.sh; then
    [[ $scenario == ok ]]
  else
    [[ $scenario != ok ]]
  fi
  case "$scenario" in
    ok)
      grep -qx backup events
      grep -q ' psql ' events
      [[ $(grep -c ' up ' events) == 1 ]] ;;
    health)
      [[ $(grep -c ' up ' events) == 2 ]]
      for service in api ai; do
        grep -q "tag old-roletrail-personal-$service-1 roletrail-personal-$service:latest" events
      done ;;
    invalid|malformed) [[ ! -s events ]] ;;
    stale|provenance) if grep -Eq " pull | psql | up " events; then exit 1; fi ;;
    *) if grep -q ' up ' events; then exit 1; fi ;;
  esac
  echo "Passed: $scenario"
done
