<script>
  let { id, name = '', photoPath = null, updatedAt = '', className = '' } = $props();
  let imageFailed = $state(false);
  const initials = $derived(name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'US');

  $effect(() => {
    photoPath;
    updatedAt;
    imageFailed = false;
  });
</script>

<span class="profile-avatar {className}">
  {#if id && photoPath && !imageFailed}
    <img
      src={`/api/avatar/${id}?v=${encodeURIComponent(updatedAt || photoPath)}`}
      alt={`Foto profil ${name}`}
      class="h-full w-full object-cover"
      onerror={() => imageFailed = true}
    />
  {:else}
    <span aria-hidden="true">{initials}</span>
  {/if}
</span>

<style>
  .profile-avatar { display: inline-grid; flex: none; overflow: hidden; place-items: center; }
</style>
