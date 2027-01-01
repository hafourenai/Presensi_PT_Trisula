# Presensi Karyawan

Aplikasi presensi internal PT Trisula, berbahasa Indonesia, mobile-first, dengan waktu Asia/Jakarta (WIB). Ringkasan ini mencerminkan kode sampai commit `ba348ce`.

## Arsitektur produksi

SvelteKit 2, Svelte 5, Tailwind CSS 4, dan adapter-node menghasilkan server Node.js 22 di `build`.

- **Supabase Cloud** menangani Auth dan Storage foto.
- **Data aplikasi hybrid:** saat `DATABASE_URL` terisi, operasi tabel dan RPC berjalan di PostgreSQL lokal; Auth dan Storage tetap di cloud. Tanpa variabel itu, data aplikasi menggunakan Supabase Cloud. Compose mengisi koneksi PostgreSQL lokal secara default.
- **Docker Compose:** `app` menjalankan aplikasi; `postgres` memakai `postgres:16-alpine` dengan volume persisten; `admin-tools` tersedia melalui profil `tools` untuk CLI administrator.
- **Nginx** menerima HTTPS untuk `presensi.trisulaprimaagung.my.id` (karyawan) dan `admin.trisulaprimaagung.my.id` (administrator/HR). Keduanya diteruskan ke `127.0.0.1:3002`; port aplikasi terikat ke loopback. Compose masih menyimpan Caddy dalam profil opsional `caddy`, yang tidak digunakan pada deployment produksi Nginx ini.

## Fitur dan akses

| Area | Perilaku saat ini |
| --- | --- |
| Login | `/login` memakai NIP dan password; role dan host diperiksa di server. Karyawan diarahkan ke `/presensi/mobile`, administrator/HR ke `/admin/dashboard`. |
| Presensi | Desktop `/presensi` dan mobile `/presensi/mobile` memakai aturan jadwal, keterlambatan, dan kunci checkout yang selaras. Checkout memerlukan presensi masuk dan jam pulang sudah tercapai; waktu server WIB menjadi acuan. |
| GPS dan foto | `POST /api/presensi` mewajibkan `lat`/`lng` valid dan memeriksa radius dengan `calculateDistance` di server sebelum pencatatan. Lokasi profil didahulukan, lalu pengaturan kantor; koordinat tidak valid ditolak. Foto disaring sebagai JPEG maksimal 5 MiB. |
| Layanan pribadi | `/riwayat` untuk riwayat pribadi; `/profil` untuk biodata dan permintaan password. |
| Backoffice | `/admin/karyawan` dan `/admin/laporan` tersedia untuk administrator/HR aktif. `/admin/akun`, `/admin/pengaturan`, dan `/admin/audit-log` khusus administrator. |
| Antarmuka | Bottom nav liquid pill mendukung pointer scrubbing, KPI dashboard memakai count-up, `PageSkeleton` mengikuti layout route tujuan, dan lonceng kanan atas header membuka dropdown notifikasi sesuai penerima. |

Presensi tidak memakai fallback WFH, toleransi keterlambatan 100 menit, atau koordinat hardcoded. Default radius 100 **meter** tetap tersedia bila radius belum diisi; ini bukan toleransi waktu. Kamera dan geolokasi browser memerlukan izin pengguna dan konteks aman (HTTPS atau localhost).

### Password dan perangkat utama

- `karyawan` dan `admin_hr` hanya dapat mengajukan permintaan lupa/ganti password dari Perangkat Utama yang dipercaya. `password_requests` menyimpan maksimal satu permintaan pending per akun; hanya administrator aktif yang menyetujui, menolak, atau menjalankan reset langsung.
- Reset yang disetujui memakai password aplikasi `password1234` dan memasang `must_change_password = true`. Pengguna wajib menggantinya lewat `/ganti-password` sebelum melanjutkan; alur password awal juga memakai halaman tersebut.
- Identitas perangkat disimpan di `localStorage` dengan key `app_presence_device_id`. Login dari perangkat berbeda dapat menghasilkan HTTP `409` dengan `deviceMismatch`. Identifier browser ini bukan bukti perangkat keras.

Lihat [audit keamanan dan handover](docs/security-audit-handover.md) untuk hardening otorisasi, GPS/upload, URL Maps, signed storage, notifikasi, dan throttling. Dokumen itu juga mencatat keputusan tertunda tentang kebijakan HR, cookie HttpOnly, CSP, pesan publik, serta batasan throttling per proses dan GPS browser.

## Environment

Salin `.env.example` menjadi `.env` dan isi konfigurasi melalui kanal pengelolaan secret yang sesuai. Jangan commit `.env`. Tabel berikut hanya memuat **nama variabel**, tanpa nilai kredensial.

| Kebutuhan | Nama variabel |
| --- | --- |
| Wajib untuk Auth dan Storage | `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` |
| Data aplikasi lokal | `DATABASE_URL`; Compose memakai `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` untuk koneksi default. Tetapkan kredensial produksi sendiri. |
| Portal dan host | `EMPLOYEE_ORIGIN`, `ADMIN_ORIGIN`, `INTERNAL_HOSTS`. Origin memiliki default dua portal produksi di atas; host internal tambahan diatur eksplisit. |
| Adapter dan port Compose | `NODE_ENV`, `HOST`, `PORT`, `APP_PORT`, `PROTOCOL_HEADER`, `HOST_HEADER`, `ADDRESS_HEADER`, `BODY_SIZE_LIMIT` |
| Opsional: cache dan pool | `AUTH_CACHE_TTL_MS`, `LOCAL_DB_CACHE_TTL_MS`, `PG_POOL_MAX` |
| Opsional: Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
| Bootstrap lewat npm | `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NIP`, `INITIAL_ADMIN_NAME` |
| Rotasi lewat npm | `ROTATION_ADMIN_EMAIL`, `ROTATION_ADMIN_PASSWORD`, `ROTATION_ADMIN_NIP`, `ROTATION_ADMIN_NAME`, `PREVIOUS_ADMIN_ROLE`, `DEACTIVATE_PREVIOUS_ADMIN` |

`SUPABASE_SECRET_KEY` dan `DATABASE_URL` hanya digunakan di server. Jangan beri prefix `PUBLIC_` pada secret. `EMPLOYEE_DOMAIN` dan `ADMIN_DOMAIN` dipakai profil Caddy opsional, bukan routing aplikasi Nginx.

### Header Nginx dan alamat klien

Compose menetapkan `ADDRESS_HEADER=x-real-ip`, `PROTOCOL_HEADER=x-forwarded-proto`, dan `HOST_HEADER=x-forwarded-host`. Pada kedua virtual host Nginx, teruskan:

```nginx
proxy_pass http://127.0.0.1:3002;
proxy_set_header Host $host;
proxy_set_header X-Forwarded-Host $host;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Real-IP $remote_addr;
```

Nginx harus menimpa header alamat klien dengan alamat koneksi yang dipercaya. `XFF_DEPTH` hanya berlaku bila `ADDRESS_HEADER` memakai `x-forwarded-for`; variabel itu tidak memengaruhi `x-real-ip`. Jika header yang dikonfigurasi pada `ADDRESS_HEADER` tidak ada, adapter melempar error saat `getClientAddress()` dipanggil. Healthcheck Compose sudah mengirim header proxy yang diperlukan; pemeriksaan langsung ke loopback juga harus menyertakannya.

## Menjalankan dan menguji lokal

Gunakan Node.js 22.x dan npm. Setelah environment dan database siap:

```sh
npm ci
npm run dev
```

Buka alamat yang dicetak Vite. Host `localhost` dan `127.0.0.1` diizinkan otomatis pada mode development. Konfigurasi Supabase diperlukan untuk autentikasi.

```sh
npm test
npm run check
npm run build
npm run preview
```

`test` menjalankan suite Node test; `check` memeriksa JavaScript/JSDoc dan Svelte; `build` menghasilkan server adapter-node; `preview` memeriksa build lokal. `npm run check:supabase` dan `npm run check:database` memeriksa koneksi/struktur Supabase Cloud dengan `.env` yang sudah diisi, bukan database lokal.

## Migrasi: dua target berbeda

**Supabase Cloud:** gunakan Supabase CLI yang sudah diarahkan ke proyek cloud yang benar untuk menerapkan `supabase/migrations/`:

```sh
supabase db push
```

Migrasi cloud termasuk `20261227000100_password_requests.sql` untuk tabel permintaan password dan kebijakan aksesnya. Perintah ini tidak memperbarui PostgreSQL lokal.

**PostgreSQL lokal:** `scripts/migrate-local-db.mjs` menerapkan `supabase/local_schema.sql`, termasuk `password_requests`, ke database pada `DATABASE_URL`:

```sh
npm run db:migrate:local
```

Koneksi harus dapat dijangkau dari lingkungan eksekusinya. Untuk jaringan database Compose:

```sh
docker compose --profile tools run --build --rm admin-tools node scripts/migrate-local-db.mjs
```

Volume PostgreSQL baru diinisialisasi dari `supabase/local_schema.sql`; volume yang sudah ada memerlukan migrasi eksplisit. Jangan pipe `supabase/migrations/*.sql` langsung ke `postgres:16-alpine`: role/fasilitas Supabase seperti `anon` tidak tersedia pada PostgreSQL biasa. Siapkan backup sebelum perubahan skema.

## Bersihkan data pengujian (sisakan administrator)

Jalankan dari direktori proyek **di VPS**. Prosedur ini menghapus akun selain administrator, presensi, perangkat, notifikasi, permintaan password, audit log, hari libur, departemen, dan semua foto pada dua bucket. Pengaturan kantor dan akun administrator tetap ada. Hentikan aplikasi selama reset agar tidak ada data baru ditulis di tengah proses.

```sh
set -o pipefail
docker compose stop app
mkdir -p /opt/presensi/backups
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' | gzip > "/opt/presensi/backups/presensi-before-reset-$(date +%F-%H%M).sql.gz"
docker compose --profile tools run --build --rm admin-tools npm run db:reset:test
```

Pratinjau menampilkan kode proyek Supabase. Setelah memastikan proyek dan jumlah data sesuai, jalankan reset dengan kode itu:

```sh
docker compose --profile tools run --rm admin-tools npm run db:reset:test -- --execute --project-ref=KODE_PROYEK
```

Pastikan perintah `--execute` di atas selesai dengan pesan **PostgreSQL VPS, Auth, dan Storage bersih**. SQL berikutnya akan menolak berjalan selama masih ada akun Auth selain administrator. Lalu jalankan isi [`supabase/reset-test-data-cloud.sql`](supabase/reset-test-data-cloud.sql) di **Supabase SQL Editor** untuk membersihkan tabel cloud lama, termasuk audit log yang tidak dapat dihapus lewat API. Hasil query terakhir harus menunjukkan `auth_users=1`, `profiles=1`, `settings=1`, dan tabel data uji lainnya `0`. Setelah itu:

```sh
docker compose start app
```

Jika ada langkah yang gagal, jangan jalankan `db:sync:local`: sinkronisasi itu dapat memasukkan kembali data cloud lama. Skrip reset aman dijalankan ulang setelah penyebab kegagalan diperbaiki.

## Administrator tunggal

Role `administrator` bersifat singleton. Dari root repository, gunakan Bash, Docker Compose, dan `.env` yang sudah diisi:

```sh
./scripts/manage-admin.sh
```

| Menu | Operasi |
| --- | --- |
| 1 | List akun administrator dan admin_hr. |
| 2 | Create/bootstrap bila administrator belum ada; password minimal 12 karakter. |
| 3 | Rotate ke administrator baru; akun lama diturunkan ke admin_hr atau karyawan. |
| 4 | Update administrator saat ini; field kosong mempertahankan nilai lama. |
| 5 | Delete akun admin_hr, termasuk mantan administrator yang didemote ke admin_hr. Administrator aktif tidak dapat dihapus; akun yang didemote ke karyawan tidak ditargetkan menu ini. |

CLI meminta konfirmasi untuk perubahan dan menjalankan helper lewat `admin-tools`. `Dockerfile.admin` memakai `npm ci --omit=dev --ignore-scripts`. Alternatif noninteraktif tersedia sebagai `npm run admin:bootstrap` dan `npm run admin:rotate`; `npm run seed:admin` juga tersedia untuk bootstrap dengan `.env` wajib.

## Deployment dan pembaruan

Siapkan environment, migrasi pada kedua target yang digunakan, dan Nginx. Deployment awal:

```sh
docker compose up -d --build app
```

Pembaruan manual dari checkout bersih:

```sh
git pull --ff-only origin main
docker compose up -d --build app
```

Gunakan `docker compose up -d app` tanpa `--build` hanya bila image yang diperlukan sudah dibangun.

`deploy-vps.sh` memvalidasi lokasi repository, branch `main`, dan working tree bersih; menjalankan `git pull --ff-only origin main`, `docker compose build`, lalu `docker compose up -d app --remove-orphans`; menampilkan status dan 100 baris log aplikasi; kemudian memeriksa `/login` dengan curl. Variabel konfigurasinya adalah `APP_DIR` dan `HEALTH_URL`. Script saat ini tidak membuat backup atau menjalankan migrasi; lakukan terpisah bila diperlukan.

```sh
bash deploy-vps.sh
```

Atur `APP_DIR` ke checkout yang benar dan `HEALTH_URL` ke URL login melalui Nginx agar header proxy tersedia. URL loopback default script tidak menyertakan header tersebut sehingga belum memvalidasi konfigurasi proxy produksi. Setelah deployment, periksa status container, login kedua portal, izin role, dan alur presensi.

Rujukan: [audit keamanan dan keputusan tertunda](docs/security-audit-handover.md), [catatan desain](docs/design-handoff.md), dan [wiki modul](docs/wiki/README.md). Beberapa panduan lama mencerminkan tahap implementasi sebelumnya; gunakan README ini sebagai ringkasan kode pada commit acuan.
