<script lang="ts">
  let { size = 22 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" r="10.5" fill="#ffc94d" stroke="#c98a14" stroke-width="2" />
  <circle cx="12" cy="12" r="7" fill="none" stroke="#e9a826" stroke-width="1.5" />
  <path d="M12 16.2 C7.8 13.3 9 9.6 12 11.6 C15 9.6 16.2 13.3 12 16.2 Z" fill="#fff3c4" />
</svg>
