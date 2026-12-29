#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

compose_personal() {
  local args=(--project-name roletrail-personal --env-file .env.personal -f compose.personal.yaml)
  if [[ -f .env.monitoring ]]; then
    args+=(--env-file .env.monitoring -f infra/monitoring/compose.yaml)
  fi
  docker compose "${args[@]}" "$@"
}

case "${1:-}" in
  init)
    if [[ -e .env.personal ]]; then
      echo "Already configured. Keeping .env.personal unchanged." >&2
      exit 1
    fi
    read -rp 'Owner email: ' email
    [[ $email =~ ^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo "Invalid email" >&2; exit 1; }
    db_password=$(openssl rand -hex 32)
    service_token=$(openssl rand -hex 32)
    keys_secret=$(openssl rand -hex 32)
    set -C
    cat > .env.personal <<SETTINGS
PERSONAL_EMAIL=$email
PERSONAL_TIME_ZONE=UTC
PERSONAL_DB_PASSWORD=$db_password
PERSONAL_SERVICE_TOKEN=$service_token
PERSONAL_KEYS_SECRET=$keys_secret
PERSONAL_OPENAI_KEY=
PERSONAL_ANTHROPIC_KEY=
SETTINGS
    echo "Saved .env.personal. Keep a private backup of this file."
    ;;
  up)
    compose_personal config --quiet
    compose_personal build api ai
    compose_personal up -d --wait db redis
    compose_personal exec -T db psql -X -1 -v ON_ERROR_STOP=1 -U career -d career_assistant < infra/schema.sql
    compose_personal up -d --wait
    echo "Roletrail is listening on 127.0.0.1:3030. For first use run bash infra/personal.sh owner"
    ;;
  monitor)
    [[ -f .env.personal ]] || { echo "Run init and up first" >&2; exit 1; }
    if [[ ! -f .env.monitoring ]]; then
      password=$(openssl rand -hex 24)
      (set -C; printf 'ROLETRAIL_GRAFANA_PASSWORD=%s\n' "$password" > .env.monitoring)
    fi
    compose_personal config --quiet
    compose_personal up -d --wait prometheus grafana
    echo "Grafana on 127.0.0.1:3031. User admin. Initial password in .env.monitoring."
    ;;
  logs) compose_personal logs --no-color --tail 200 api ai ;;
  owner|reset)
    read -rsp 'Password (12 to 128 characters): ' first
    echo
    read -rsp 'Repeat password: ' second
    echo
    [[ $first == "$second" ]] || { echo "Passwords do not match" >&2; exit 1; }
    printf '%s' "$first" | compose_personal exec -T api node services/api/dist/auth/provision.js "$1"
    ;;
  backup)
    mkdir -p .personal-backups
    file=".personal-backups/roletrail-$(date -u +%Y%m%dT%H%M%SZ).dump"
    set -C
    compose_personal exec -T db pg_dump -Fc -U career career_assistant > "$file.partial"
    compose_personal exec -T db pg_restore --list < "$file.partial" > /dev/null
    mv -n "$file.partial" "$file"
    echo "Backup saved to $file"
    ;;
  status) compose_personal ps ;;
  stop) compose_personal stop ;;
  *) echo "Usage: bash infra/personal.sh init|up|owner|reset|backup|monitor|logs|status|stop" >&2; exit 1 ;;
esac
