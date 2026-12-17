<script lang="ts">
  let { size = 32, color = 'var(--pink)' }: { size?: number; color?: string } = $props();
</script>

<svg width={size} height={size} viewBox="-6 -6 12 12" aria-hidden="true"><path d="M0 4.5 C-6.5 0 -4.5 -5.5 0 -2.4 C4.5 -5.5 6.5 0 0 4.5 Z" fill={color} /></svg>
