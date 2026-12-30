#!/usr/bin/env bash
# Install as a root-owned SSH forced command. Never evaluate client commands.
set -euo pipefail
umask 077
export PATH="/usr/local/lib/roletrail:$PATH"
cd /home/ubuntu/roletrail
exec 9>/run/lock/roletrail-release.lock
flock -n 9 || { echo "Deployment already running" >&2; exit 1; }

IFS= read -rt 15 protocol
[[ $protocol == v2 ]] || exit 2
IFS= read -rt 15 revision
IFS= read -rt 15 actor
IFS= read -rt 15 token
IFS= read -rt 15 api_digest
IFS= read -rt 15 ai_digest
[[ $api_digest =~ ^sha256:[0-9a-f]{64}$ && $ai_digest =~ ^sha256:[0-9a-f]{64}$ ]] || exit 2
[[ $revision =~ ^[0-9a-f]{40}$ && $actor =~ ^[a-zA-Z0-9_-]+(\[bot\])?$ && -n $token ]] || exit 2

repo=tohoporomorongo/roletrail
registry=ghcr.io/$repo
project=roletrail-personal
compose() {
  docker compose -p "$project" --env-file .env.personal -f compose.personal.yaml "$@"
}
activate() {
  docker tag "$1" "$project-api:latest" || return 1
  docker tag "$2" "$project-ai:latest" || return 1
  compose up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 120 api ai || return 1
  curl -fsS --max-time 10 http://127.0.0.1:3030/health >/dev/null || return 1
  curl -fsS --max-time 10 http://127.0.0.1:3030/roletrail/ | grep -i '<title>Roletrail' >/dev/null
}

old_api=$(docker inspect -f '{{.Image}}' "$project-api-1")
old_ai=$(docker inspect -f '{{.Image}}' "$project-ai-1")
work=$(mktemp -d)
rollback=0
cleanup() {
  local status=$?
  trap - EXIT HUP INT TERM
  if (( rollback )); then
    echo "Activation failed. Restoring previous images." >&2
    activate "$old_api" "$old_ai" || echo "Rollback failed. Check containers immediately." >&2
    status=1
  fi
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' HUP TERM INT

# Keep the job-scoped registry credential off the persistent Docker config.
printf '%s' "$token" | docker --config "$work" login ghcr.io -u "$actor" --password-stdin
verify() {
  GH_TOKEN="$token" GH_CONFIG_DIR="$work/gh" DOCKER_CONFIG="$work" gh "$@"
}
current_main() {
  [[ $(verify api "repos/$repo/commits/main" --jq .sha) == "$revision" ]]
}
current_main
for service in api ai; do
  digest=$api_digest
  if [[ $service == ai ]]; then digest=$ai_digest; fi
  image="$registry-$service@$digest"
  verify attestation verify "oci://$image" --repo "$repo" \
    --signer-workflow "$repo/.github/workflows/deploy.yml" \
    --source-ref refs/heads/main --source-digest "$revision" --deny-self-hosted-runners
  docker --config "$work" pull -q "$image"
  [[ $(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") == "$revision" ]]
done
current_main
unset token
docker --config "$work" logout ghcr.io

# Pin local IDs for activation, including the first rollback from a locally built release.
api=$(docker image inspect -f '{{.Id}}' "$registry-api@$api_digest")
ai=$(docker image inspect -f '{{.Id}}' "$registry-ai@$ai_digest")
docker tag "$old_api" "$project-api:previous"
docker tag "$old_ai" "$project-ai:previous"
docker run --rm --network none --entrypoint cat "$api" /app/infra/schema.sql > "$work/schema.sql"
test -s "$work/schema.sql"
bash infra/personal.sh backup
# Schema updates must remain compatible with the previous application version.
compose exec -T db psql -X -q -1 -v ON_ERROR_STOP=1 -U career -d career_assistant < "$work/schema.sql"
rollback=1
activate "$api" "$ai"
rollback=0
printf 'Deployed %s\n' "$revision"
