#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/var/www/presensi-karyawan}"
APP_USER="${APP_USER:-presensi}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/presensi-karyawan}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.yml}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3002/login}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Jalankan script ini sebagai root agar backup, ownership, dan Docker dapat dikelola." >&2
  exit 1
fi
if ! id "$APP_USER" >/dev/null 2>&1; then
  echo "User aplikasi '$APP_USER' tidak ditemukan." >&2
  exit 1
fi
if [[ ! -d "$APP_DIR/.git" || ! -f "$APP_DIR/$COMPOSE_FILE" ]]; then
  echo "Repository atau file $COMPOSE_FILE tidak ditemukan di $APP_DIR." >&2
  exit 1
fi

compose() { docker compose -f "$APP_DIR/$COMPOSE_FILE" "$@"; }
run_as_app() { sudo -u "$APP_USER" bash -lc "cd '$APP_DIR' && $*"; }

cd "$APP_DIR"
echo "[1/6] Memeriksa working tree"
if [[ -n "$(sudo -u "$APP_USER" git -C "$APP_DIR" status --porcelain)" ]]; then
  echo "Deployment dibatalkan: repository VPS memiliki perubahan lokal." >&2
  exit 1
fi

echo "[2/6] Membuat backup database lokal jika container PostgreSQL aktif"
mkdir -p "$BACKUP_DIR"
chmod 0750 "$BACKUP_DIR"
if compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  backup_file="$BACKUP_DIR/presensi-$(date +%Y%m%d-%H%M%S).sql.gz"
  if compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip -c > "$backup_file"; then
    chown "$APP_USER:$APP_USER" "$backup_file"
    chmod 0640 "$backup_file"
    echo "Backup tersimpan: $backup_file"
  else
    rm -f "$backup_file"
    echo "Backup PostgreSQL gagal; deployment dihentikan." >&2
    exit 1
  fi
else
  echo "Container postgres tidak aktif; diasumsikan database dikelola eksternal, backup dilewati."
fi

echo "[3/6] Mengambil source terbaru"
run_as_app "git pull --ff-only origin main"

echo "[4/6] Membangun image produksi"
compose build --pull app

echo "[5/6] Menjalankan layanan"
compose up -d --remove-orphans

echo "[6/6] Menunggu health check"
for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error "$HEALTH_URL" >/dev/null; then
    echo "Deployment berhasil; aplikasi sehat di $HEALTH_URL"
    exit 0
  fi
  sleep 2
done

echo "Health check gagal setelah 60 detik. Status layanan:" >&2
compose ps >&2
exit 1
