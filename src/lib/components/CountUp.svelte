<script>
  import { countUp, formatCount } from '$lib/count-up.js';
  let { value, options = {} } = $props();
</script>

<span class="count-up"><span class="sr-only">{formatCount(value, options)}</span><span aria-hidden="true" use:countUp={{ value, options }}>{formatCount(value, options)}</span></span>

<style>
  .count-up { font-variant-numeric: tabular-nums; }
</style>

