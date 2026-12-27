#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  printf '%s\n' 'Docker CLI tidak ditemukan. Jalankan skrip ini pada VPS dengan Docker Compose tersedia.' >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  printf '%s\n' 'Docker Compose plugin tidak tersedia.' >&2
  exit 1
fi
if [[ ! -f .env ]]; then
  printf '%s\n' 'File .env tidak ditemukan di root repository. Operasi membutuhkan konfigurasi Supabase.' >&2
  exit 1
fi

on_interrupt() { printf '\n%s\n' 'Dibatalkan. Tidak ada password yang ditampilkan.'; exit 130; }
trap on_interrupt INT TERM

run_helper() {
  local action="$1"; shift
  local payload="action=$(printf '%s' "$action" | base64 -w0)"
  local pair key value
  for pair in "$@"; do
    key="${pair%%=*}"
    value="${pair#*=}"
    payload+=$'\n'"${key}=$(printf '%s' "$value" | base64 -w0)"
  done
  printf '%s\n' "$payload" | docker compose --profile tools run --build --rm -T admin-tools node scripts/manage-admin.mjs
}

read_required() {
  local prompt="$1" variable="$2" value
  read -r -p "$prompt" value
  if [[ -z "${value//[[:space:]]/}" ]]; then printf '%s\n' 'Nilai wajib diisi.' >&2; return 1; fi
  printf -v "$variable" '%s' "$value"
}
read_password() {
  local label="$1" minimum="${2:-8}" first second
  while true; do
    read -r -s -p "$label (min. $minimum karakter): " first; printf '\n'
    read -r -s -p 'Ulangi password: ' second; printf '\n'
    if (( ${#first} < minimum )); then printf 'Password minimal %s karakter.\n' "$minimum" >&2
    elif [[ "$first" != "$second" ]]; then printf '%s\n' 'Konfirmasi password tidak cocok.' >&2
    else PASSWORD_VALUE="$first"; unset first second; return 0
    fi
    unset first second
  done
}
confirm_action() { local expected="$1" answer; read -r -p "Ketik '$expected' untuk melanjutkan: " answer; [[ "$answer" == "$expected" ]]; }

while true; do
  printf '\n%s\n' '=== Pengelolaan Administrator ===' '1. List akun administrator / admin_hr' '2. Create / Bootstrap administrator' '3. Rotate administrator' '4. Update administrator saat ini' '5. Delete akun admin_hr / administrator yang sudah didemote' '0. Exit'
  read -r -p 'Pilih menu: ' choice || exit 0
  case "$choice" in
    1) run_helper list ;;
    2)
      run_helper list
      printf '%s\n' 'Bootstrap memakai alur resmi seed-admin; validasi password existing flow minimal 12 karakter.'
      read_required 'Email: ' email && read_required 'NIP: ' nip && read_required 'Nama: ' name || continue
      read_password 'Password administrator' 12 || continue
      password="$PASSWORD_VALUE"; unset PASSWORD_VALUE
      if confirm_action 'CREATE ADMINISTRATOR'; then run_helper bootstrap "email=$email" "nip=$nip" "name=$name" "password=$password"; else printf '%s\n' 'Tidak jadi membuat akun.'; fi
      unset password
      ;;
    3)
      run_helper list
      read_required 'Email calon administrator: ' email && read_required 'NIP calon: ' nip && read_required 'Nama calon: ' name || continue
      read -r -p 'Role administrator lama [admin_hr/karyawan] (default admin_hr): ' previous_role
      previous_role="${previous_role:-admin_hr}"
      if [[ "$previous_role" != admin_hr && "$previous_role" != karyawan ]]; then printf '%s\n' 'Role harus admin_hr atau karyawan.' >&2; continue; fi
      read_password 'Password calon administrator' 12 || continue
      password="$PASSWORD_VALUE"; unset PASSWORD_VALUE
      if confirm_action 'ROTATE ADMINISTRATOR'; then run_helper rotate "email=$email" "nip=$nip" "name=$name" "previousRole=$previous_role" "password=$password"; else printf '%s\n' 'Rotasi dibatalkan.'; fi
      unset password
      ;;
    4)
      run_helper list
      printf '%s\n' 'Kosongkan field untuk mempertahankan nilai saat ini.'
      read_required 'ID administrator (dari daftar): ' id || continue
      read -r -p 'Nama baru [kosong = tetap]: ' name
      read -r -p 'NIP baru [kosong = tetap]: ' nip
      read -r -p 'Email baru [kosong = tetap]: ' email
      password=''
      read -r -p 'Ubah password? [y/N]: ' change_password
      if [[ "$change_password" == y || "$change_password" == Y ]]; then read_password 'Password baru' || continue; password="$PASSWORD_VALUE"; unset PASSWORD_VALUE; fi
      if [[ -z "$name$nip$email$password" ]]; then printf '%s\n' 'Tidak ada perubahan diminta.'; continue; fi
      if confirm_action 'UPDATE ADMINISTRATOR'; then run_helper update "id=$id" "name=$name" "nip=$nip" "email=$email" "password=$password"; else printf '%s\n' 'Pembaruan dibatalkan.'; fi
      unset password
      ;;
    5)
      run_helper list
      read_required 'Target ID, NIP, atau email: ' identifier || continue
      run_helper inspect-delete "identifier=$identifier"
      if confirm_action "DELETE $identifier"; then run_helper delete "identifier=$identifier"; else printf '%s\n' 'Penghapusan dibatalkan.'; fi
      ;;
    0) printf '%s\n' 'Selesai.'; exit 0 ;;
    *) printf '%s\n' 'Pilihan tidak dikenal.' >&2 ;;
  esac
done
