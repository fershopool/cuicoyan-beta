#!/usr/bin/env bash
# Prueba las migraciones en una base local desechable (Postgres 14+ con psql). Nunca apunta a Supabase.
# Uso: PGUSER=postgres bash supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="cuicoyan_mig_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }
run -f "$here/stubs.sql"
for pass in 1 2; do  # dos pasadas: las migraciones deben ser idempotentes
  for file in "$here"/../migrations/*.sql; do run -f "$file"; done
done
echo '--- Estado de migraciones (checks/estado_migraciones.sql)'
run -f "$here/../checks/estado_migraciones.sql"
run -f "$here/moderation.test.sql"
