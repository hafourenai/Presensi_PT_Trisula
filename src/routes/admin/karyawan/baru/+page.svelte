<script>
  import { enhance } from '$app/forms';
  import { UserPlus, ArrowLeft, ShieldAlert } from '@lucide/svelte';

  let { form } = $props();
  let loading = $state(false);
  let generatedPassword = $state('');


  function generateRandomPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let pwd = '';
    for (let i = 0; i < 10; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    generatedPassword = pwd;
  }

</script>

<svelte:head>
  <title>Tambah Akun Karyawan — Admin Portal</title>
</svelte:head>

<div class="mx-auto max-w-2xl space-y-6">
  <div class="flex items-center gap-3">
    <a href="/admin/karyawan" class="rounded-xl border border-rule bg-white p-2 text-text-secondary hover:bg-paper">
      <ArrowLeft class="h-4 w-4" />
    </a>
    <div>
      <h1 class="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">Tambah Karyawan Baru</h1>
      <p class="mt-0.5 text-xs text-text-secondary">Buat kredensial akun dan biodata kepegawaian baru</p>
    </div>
  </div>

  <div class="rounded-3xl border border-rule/80 bg-white p-4 shadow-xs sm:p-8">
    {#if form?.created}
      <div class="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
        <p class="font-bold">Akun berhasil dibuat. Salin kredensial ini sekarang untuk karyawan.</p>
        <p class="mt-2">NIP: <strong data-nip>{form.created.nip}</strong></p>
        <p>Kata sandi awal: <strong class="font-mono">{form.created.password}</strong></p>
        <a class="mt-2 inline-block font-semibold underline" href={`/admin/karyawan/${form.created.id}`}>Lihat detail karyawan</a>
      </div>
    {/if}
    {#if form?.error}
      <div class="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
        <ShieldAlert class="h-4 w-4 text-red-600 shrink-0" />
        <span>{form.error}</span>
      </div>
    {/if}

    <form
      method="POST"
      use:enhance={() => {
        loading = true;
        return async ({ update }) => {
          loading = false;
          await update();
        };
      }}
      class="space-y-4"
    >
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="nip" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            NIP / Username Presensi *
          </label>
          <input
            id="nip"
            data-nip
            name="nip"
            type="text"
            required
            placeholder="Contoh: KRY001"
            class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
          />
        </div>

        <div>
          <label for="full_name" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            Nama Lengkap *
          </label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            required
            placeholder="Nama lengkap karyawan"
            class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
          />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="email" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            Alamat Email *
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            placeholder="email@perusahaan.com"
            class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
          />
        </div>

        <div>
          <label for="role" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            Role Akun *
          </label>
          <select
            id="role"
            name="role"
            class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-3 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none"
          >
            <option value="karyawan">Karyawan (Presensi)</option>
            <option value="admin_hr">Admin HR</option>
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs">
          <span class="font-semibold uppercase tracking-wider text-text-primary">Lokasi Kerja</span>
          <p class="mt-1 text-text-secondary">Head Office · mengikuti titik dan radius dari Pengaturan</p>
        </div>
        <div>
          <label for="position" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            Jabatan
          </label>
          <input
            id="position"
            name="position"
            type="text"
            list="position-suggestions"
            placeholder="Contoh: Staf Operasional"
            class="mt-1.5 w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
          />
          <datalist id="position-suggestions">
            <option value="Staf Operasional"></option>
            <option value="Staf Administrasi"></option>
            <option value="Supervisor"></option>
            <option value="Manajer"></option>
            <option value="Admin HR"></option>
          </datalist>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between">
          <label for="password" class="block text-xs font-semibold uppercase tracking-wider text-text-primary">
            Kata Sandi Awal *
          </label>
          <button
            type="button"
            onclick={generateRandomPassword}
            class="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
          >
            Buat Acak
          </button>
        </div>
        <div class="relative mt-1.5">
          <input
            id="password"
            name="password"
            type="text"
            required
            minlength="8"
            value={generatedPassword}
            placeholder="Minimal 8 karakter"
            class="w-full rounded-xl border border-rule bg-paper/50 px-4 py-3 text-xs text-text-primary font-mono hover:border-border-strong focus:border-brand focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand/10"
          />
        </div>
        <p class="mt-1 text-[11px] text-text-muted">
          Karyawan akan menggunakan NIP/Email dan kata sandi ini untuk login pertama kali, lalu otomatis diwajibkan menggantinya.
        </p>
      </div>

      <div class="pt-4">
        <button
          type="submit"
          disabled={loading}
          class="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-hover disabled:opacity-50"
        >
          {#if loading}
            <div class="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
            <span>Membuat Akun...</span>
          {:else}
            <UserPlus class="h-4 w-4" />
            <span>Simpan & Buat Akun Karyawan</span>
          {/if}
        </button>
      </div>
    </form>
  </div>
</div>
