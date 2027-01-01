#!/bin/sh
set -e

# The server runs as the user "node". Only root can hand over the volumes, and the files in them
# that an older version or a restored backup left to root
if [ "$(id -u)" = 0 ]; then
  for dir in "${UPLOAD_DIR:-/app/uploads}" "${LOG_DIR:-/app/logs}"; do
    mkdir -p "$dir"
    find "$dir" ! -user node -exec chown node:node {} +
  done
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups /bin/sh "$0" "$@"
fi

export PGPASSWORD="${POSTGRES_PASSWORD:-postgres}"
PGUSER="${POSTGRES_USER:-postgres}"
DB_NAME="${POSTGRES_DB:-research_progress}"

echo "Waiting for Postgres..."
until pg_isready -h db -U "$PGUSER" -q 2>/dev/null; do
  sleep 1
done

if ! psql -h db -U "$PGUSER" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1; then
  echo "Creating database \"$DB_NAME\" (volume was empty or from older setup)..."
  psql -h db -U "$PGUSER" -d postgres -c "CREATE DATABASE $DB_NAME;"
fi

echo "Applying Prisma migrations..."
until npx prisma migrate deploy; do
  echo "Migrate failed, retrying in 2s..."
  sleep 2
done

exec "$@"
