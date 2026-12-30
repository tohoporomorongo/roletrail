#!/usr/bin/env bash
# Verify a logical PostgreSQL backup with synthetic data only.
set -euo pipefail
cd "$(dirname "$0")/.."

{
  cat infra/schema.sql infra/runtime-role.sql infra/runtime-role.sql
  echo "SET ROLE roletrail_app;"
  cat infra/restore-fixture.sql
} | docker run --rm -i --pull=never \
  --network none --user postgres --tmpfs /tmp:rw,mode=1777,size=192m \
  --tmpfs /var/lib/postgresql/data:rw,mode=1777,size=128m \
  postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93 sh -eu -c '
    export PGHOST=/tmp
    initdb -D /tmp/db -A trust --no-locale -E UTF8 >/dev/null
    pg_ctl -D /tmp/db -o "-k /tmp -h localhost -c shared_buffers=16MB" -l /tmp/server.log -w start
    createdb fixture
    createdb restored
    psql -X -q -v ON_ERROR_STOP=1 -v runtime_password=fixture -d fixture
    if psql -X -q -U roletrail_app -d fixture -c "CREATE TABLE public.forbidden(id int)"; then
      echo "Runtime role can create tables" >&2
      exit 1
    fi
    psql -X -q -U roletrail_app -d fixture -c "SELECT 1 FROM users LIMIT 1"
    pg_dump -Fc -d fixture -f /tmp/fixture.dump
    pg_restore --exit-on-error --single-transaction --no-owner -d restored /tmp/fixture.dump
    for db in fixture restored; do
      psql -X -At -v ON_ERROR_STOP=1 -d "$db" -c "SELECT * FROM restore_probe" >"/tmp/$db.rows"
    done
    test "$(wc -l </tmp/restored.rows)" -eq 1
    cmp /tmp/fixture.rows /tmp/restored.rows
    pg_ctl -D /tmp/db -m fast -w stop
    echo "Restore verified: account, application, event, resume version and PDF checksum."
  '
