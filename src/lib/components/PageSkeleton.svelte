<div class="page-skeleton" role="status" aria-label="Memuat halaman">
  <span class="sr-only">Memuat halaman...</span>
  <div class="skeleton-shimmer page-skeleton__heading"></div>
  <div class="page-skeleton__cards" aria-hidden="true">
    {#each [1, 2, 3] as card (card)}
      <div class="page-skeleton__card">
        <div class="skeleton-shimmer page-skeleton__label"></div>
        <div class="skeleton-shimmer page-skeleton__value"></div>
      </div>
    {/each}
  </div>
  <div class="page-skeleton__table" aria-hidden="true">
    <div class="skeleton-shimmer page-skeleton__table-heading"></div>
    {#each [1, 2, 3, 4] as row (row)}
      <div class="page-skeleton__row">
        <div class="skeleton-shimmer page-skeleton__cell page-skeleton__cell--wide"></div>
        <div class="skeleton-shimmer page-skeleton__cell"></div>
        <div class="skeleton-shimmer page-skeleton__cell page-skeleton__cell--short"></div>
      </div>
    {/each}
  </div>
</div>
