#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/presensi/Presensi_PT_Trisula}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3002/login}"

if [[ ! -d "$APP_DIR/.git" || ! -f "$APP_DIR/compose.yml" ]]; then
  echo "Repository Git atau compose.yml tidak ditemukan di $APP_DIR." >&2
  exit 1
fi

cd "$APP_DIR"

echo "[1/6] Memeriksa branch dan working tree"
branch="$(git branch --show-current)"
if [[ "$branch" != "main" ]]; then
  echo "Deployment dibatalkan: branch aktif '$branch', seharusnya 'main'." >&2
  exit 1
fi
git status
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Deployment dibatalkan: working tree memiliki perubahan lokal." >&2
  echo "Jika ada file backup presensi-before-reset-*.sql.gz di repository, pindahkan ke /opt/presensi/backups/ lalu jalankan ulang." >&2
  exit 1
fi

echo "[2/6] Mengambil commit terbaru tanpa merge"
git pull --ff-only origin main

echo "[3/6] Membangun image Docker Compose"
docker compose build

echo "[4/6] Mengganti container aplikasi"
docker compose up -d app --remove-orphans

echo "[5/6] Memeriksa status dan log aplikasi"
docker compose ps
docker compose logs --tail=100 app

echo "[6/6] Memeriksa health endpoint"
if curl --fail --silent --show-error "$HEALTH_URL" >/dev/null; then
  echo "Deployment berhasil; health check OK: $HEALTH_URL"
else
  echo "Health check gagal. Periksa log di atas dan konfigurasi HEALTH_URL." >&2
  exit 1
fi
