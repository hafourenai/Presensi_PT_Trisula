<script>
  import { navigating } from '$app/state';
  import { skeletonLayout } from '$lib/skeleton-layout.js';

  const layout = $derived(skeletonLayout(navigating.to?.url.pathname));
</script>

{#snippet line(width = '60%', height = '12px')}
  <div class="skeleton-shimmer line" style:width style:height></div>
{/snippet}

{#snippet heading()}
  <div class="heading">{@render line('42%', '26px')}{@render line('58%')}</div>
{/snippet}

{#snippet fields(count = 4)}
  <div class="fields">
    {#each Array(count) as _, i (i)}
      <div class="field">{@render line('45%', '10px')}{@render line('100%', '42px')}</div>
    {/each}
  </div>
{/snippet}

{#snippet table(rows = 5)}
  <div class="panel table">
    <div class="table-head skeleton-shimmer"></div>
    {#each Array(rows) as _, i (i)}
      <div class="table-row">{@render line('85%')}{@render line('65%')}{@render line('75%')}{@render line('60%')}</div>
    {/each}
  </div>
{/snippet}

{#snippet metrics(count = 4)}
  <div class="metrics" class:three={count === 3}>
    {#each Array(count) as _, i (i)}
      <div class="panel metric">{@render line('65%', '11px')}{@render line('40%', '30px')}{@render line('75%', '10px')}</div>
    {/each}
  </div>
{/snippet}

<div class="page-skeleton route-skeleton" class:mobile={layout === 'mobile'} class:profile={layout === 'profile'} class:history={layout === 'history'} class:detail={layout === 'employee-detail'} class:fallback={layout === 'fallback'} class:dashboard={layout === 'dashboard'} role="status" aria-label="Memuat halaman">
  <span class="sr-only">Memuat halaman...</span>
  <div class="layout" aria-hidden="true" data-layout={layout}>
    {#if layout === 'mobile' || layout === 'attendance'}
      {#if layout === 'attendance'}{@render heading()}{/if}
      <div class="panel attendance-hero" class:navy={layout === 'mobile'}>
        {@render line('55%', '16px')}{@render line('40%', '10px')}
        <div class="clock">{@render line('72%', '44px')}</div>
        <div class="schedule">
          {#each [1, 2] as item (item)}<div>{@render line('60%', '10px')}{@render line('80%', '19px')}{@render line('65%', '8px')}</div>{/each}
        </div>
        {@render line('85%', '12px')}
      </div>
      <div class="status-tiles">
        {#each [1, 2] as item (item)}<div class="panel status-tile">{@render line('58%', '11px')}{@render line('70%', '26px')}{@render line('80%', '10px')}</div>{/each}
      </div>
      <div class="panel device-bar">{@render line('67%', '13px')}{@render line('23%', '22px')}</div>
      {#if layout === 'attendance'}<div class="panel action-card">{@render line('65%', '14px')}{@render line('90%')}{@render line('100%', '52px')}</div>{/if}
    {:else if layout === 'dashboard'}
      {@render heading()}{@render metrics()}
      <div class="dashboard-grid">
        <div class="activity"><div class="panel toolbar">{@render line('65%', '18px')}{@render fields(2)}</div>{@render table()}</div>
        <div class="side">
          <div class="panel progress">{@render line('65%', '16px')}{@render line('35%', '30px')}{@render line('100%', '11px')}<div class="legend">{#each [1,2,3,4] as item (item)}{@render line('90%', '12px')}{/each}</div>{@render line('85%', '12px')}</div>
          <div class="panel ranking">{@render line('75%', '16px')}{#each [1,2,3] as item (item)}<div class="rank-row">{@render line('12%', '30px')}{@render line('70%', '14px')}</div>{/each}</div>
        </div>
      </div>
    {:else if layout === 'history'}
      <div class="history-heading">{@render heading()}{@render line('180px', '40px')}</div>
      {@render metrics(3)}{@render line('45%', '16px')}
      {#each [1,2,3,4] as item (item)}<div class="panel history-row">{@render line('50%', '16px')}<div class="schedule">{@render line('75%', '20px')}{@render line('75%', '20px')}</div>{@render line('85%', '10px')}</div>{/each}
    {:else if layout === 'profile'}
      {@render heading()}
      <div class="panel profile-summary"><div class="avatar skeleton-shimmer"></div>{@render line('50%', '22px')}{@render fields(4)}</div>
      <div class="panel form-card">{@render line('60%', '16px')}{@render fields(2)}</div>
      <div class="panel password-card">{@render line('60%', '16px')}<div class="device-bar">{@render line('85%', '14px')}</div>{@render line('95%')}{@render line('100%', '68px')}{@render line('100%', '40px')}</div>
    {:else if layout === 'employee-detail'}
      {@render heading()}
      <div class="detail-grid"><div class="panel profile-summary"><div class="avatar skeleton-shimmer"></div>{@render line('80%', '20px')}{@render fields(4)}</div><div class="side"><div class="panel form-card">{@render line('65%', '16px')}{@render fields(6)}{@render line('100%', '120px')}</div><div class="panel device-card">{@render line('65%', '16px')}{@render line('100%', '68px')}</div>{@render table(3)}</div></div>
    {:else if layout === 'settings'}
      {@render heading()}
      <div class="settings-grid"><div class="panel settings-form">{@render line('65%', '16px')}{@render fields(9)}{@render line('100%', '42px')}</div><div class="panel holidays">{@render line('65%', '16px')}{@render fields(2)}{#each [1,2,3] as item (item)}{@render line('100%', '42px')}{/each}</div></div>
    {:else if ['accounts', 'employees', 'reports', 'audit'].includes(layout)}
      {@render heading()}
      {#if layout === 'accounts'}<div class="panel queue">{@render line('55%', '18px')}{@render line('85%')}{@render line('100%', '72px')}{@render line('100%', '72px')}</div>{/if}
      {#if layout === 'employees' || layout === 'reports'}<div class="panel toolbar">{@render fields(4)}{#if layout === 'reports'}{@render line('100%', '40px')}{/if}</div>{/if}
      {@render table(6)}
    {:else}
      <div class="panel fallback-card">{@render heading()}{@render fields(2)}{@render line('100%', '44px')}</div>
    {/if}
  </div>
</div>

<style>
  .route-skeleton { max-width: 1180px; }
  .route-skeleton.dashboard { max-width: 1360px; }
  .route-skeleton.mobile { max-width: 480px; }
  .route-skeleton.history, .route-skeleton.detail { max-width: 896px; }
  .route-skeleton.profile { max-width: 768px; }
  .route-skeleton.fallback { max-width: 448px; }
  .layout, .heading, .side { display: grid; gap: 20px; min-width: 0; }
  .heading { gap: 12px; padding: 4px 0; }
  .panel { min-width: 0; border: 1px solid #E2E8F0; border-radius: 18px; background: #FFFFFF; }
  .line { flex-shrink: 0; max-width: 100%; }
  .attendance-hero { display: grid; gap: 12px; padding: 20px; }
  .attendance-hero.navy { background: linear-gradient(145deg, #0D2266, #071338); border-color: #0D2266; }
  .navy .line { background: rgba(255,255,255,.15); }
  .clock { padding: 6px 0; }
  .schedule, .status-tiles { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 12px; }
  .schedule > div { display: grid; gap: 7px; }
  .schedule { padding: 12px 0; }
  .navy .schedule { padding: 12px; border-radius: 14px; background: rgba(255,255,255,.06); }
  .status-tile, .action-card, .metric { display: grid; gap: 16px; padding: 18px; }
  .status-tile { min-height: 132px; }
  .device-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 16px; min-height: 64px; }
  .metrics { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; }
  .metrics.three { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .dashboard-grid { display: grid; grid-template-columns: 7fr 5fr; gap: 20px; align-items: start; }
  .activity { min-width: 0; }
  .activity .toolbar { border-radius: 18px 18px 0 0; border-bottom: 0; }
  .activity .table { border-radius: 0 0 18px 18px; }
  .toolbar, .progress, .ranking, .profile-summary, .form-card, .password-card, .device-card, .settings-form, .holidays, .queue, .fallback-card { display: grid; gap: 20px; padding: 20px; }
  .fields { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px; }
  .field { display: grid; gap: 8px; }
  .legend { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding: 4px 0; }
  .rank-row { display: flex; gap: 16px; align-items: center; }
  .table { overflow: hidden; }
  .table-head { height: 42px; border-radius: 0; }
  .table-row { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: 16px; align-items: center; min-height: 64px; padding: 12px 16px; border-top: 1px solid #E2E8F0; }
  .history-heading { display: flex; justify-content: space-between; align-items: center; gap: 20px; }
  .history-heading .heading { flex: 1; }
  .history-row { display: grid; gap: 8px; padding: 20px; }
  .avatar { width: 64px; height: 64px; border-radius: 16px; }
  .profile-summary { align-content: start; }
  .profile-summary .fields { margin-top: 8px; }
  .detail-grid { display: grid; grid-template-columns: 1fr 2fr; gap: 24px; align-items: start; }
  .detail-grid > .profile-summary .fields { grid-template-columns: 1fr; }
  .settings-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 24px; align-items: start; }
  .settings-form .fields { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .holidays .fields { grid-template-columns: 1fr; }
  .fallback-card { margin-top: 48px; }
  @media (max-width: 1100px) {
    .dashboard-grid { grid-template-columns: 1fr; }
    .dashboard-grid > .side { grid-template-columns: repeat(2,minmax(0,1fr)); align-items: start; }
  }
  @media (max-width: 1023px) { .settings-grid, .detail-grid { grid-template-columns: 1fr; } }
  @media (max-width: 900px) { .metrics:not(.three) { grid-template-columns: repeat(2,minmax(0,1fr)); } }
  @media (max-width: 640px) {
    .layout { gap: 16px; }
    .dashboard-grid > .side { grid-template-columns: 1fr; }
    .history-heading { flex-wrap: wrap; }
    .history-heading .heading { min-width: 100%; }
    .fields, .settings-form .fields { grid-template-columns: 1fr; }
    .activity .fields { grid-template-columns: 1fr 1fr; }
    .metric { padding: 14px; gap: 12px; }
    .table-row { gap: 10px; padding-inline: 12px; }
    .metrics.three .metric { padding: 12px; }
  }
</style>
