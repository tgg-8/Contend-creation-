<script lang="ts">
  import Coin from './Coin.svelte';
  let { coins }: { coins: number | undefined } = $props();
</script>

<span class="coins" aria-label="{coins ?? 0} Coins"><Coin /> <strong>{coins ?? '…'}</strong></span>

<style>
  .coins { display: inline-flex; align-items: center; gap: 6px; background: white; border-radius: 999px; padding: 5px 12px 5px 6px; box-shadow: var(--shadow); font-size: 1.05rem; }
</style>
