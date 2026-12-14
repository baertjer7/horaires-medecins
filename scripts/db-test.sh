#!/usr/bin/env bash
# Démarre un cluster PostgreSQL 16 jetable pour les tests de base (idempotent).
# Utilisable en root (initdb refuse root : on passe par l'utilisateur « postgres »).
set -euo pipefail

PORT=54329
BASE="${TMPDIR:-/tmp}"
DATA="$BASE/pg-horaires"
export DATABASE_URL="${DATABASE_URL:-postgres://postgres@127.0.0.1:$PORT/postgres}"

# Localise les binaires PostgreSQL (PATH, sinon /usr/lib/postgresql/*/bin)
if ! command -v pg_ctl >/dev/null 2>&1; then
  for d in /usr/lib/postgresql/16/bin /usr/lib/postgresql/*/bin; do
    if [ -x "$d/pg_ctl" ]; then PATH="$d:$PATH"; break; fi
  done
fi
command -v pg_ctl >/dev/null 2>&1 || { echo "PostgreSQL introuvable (installer postgresql-16)" >&2; exit 1; }
PGBIN="$(dirname "$(command -v pg_ctl)")"

# En root, exécuter les commandes pg sous un utilisateur non privilégié
run() {
  if [ "$(id -u)" -eq 0 ]; then
    runuser -u postgres -- env "PATH=$PGBIN:$PATH" "$@"
  else
    "$@"
  fi
}

if pg_isready -q -h 127.0.0.1 -p "$PORT" 2>/dev/null; then
  echo "Postgres déjà actif sur le port $PORT"
  exit 0
fi

if [ ! -f "$DATA/PG_VERSION" ]; then
  rm -rf "$DATA"
  mkdir -p "$DATA"
  [ "$(id -u)" -eq 0 ] && chown postgres "$DATA"
  run initdb -D "$DATA" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
fi

run pg_ctl -D "$DATA" -l "$DATA/server.log" -w \
  -o "-p $PORT -k $DATA -c listen_addresses=127.0.0.1 -c fsync=off" start >/dev/null
echo "Postgres démarré sur le port $PORT"
