<script lang="ts">
  /** Selbst gezeichnete Tiere. mood steuert Gesicht und kleine Animation. */
  import type { AnimalId } from '../../../shared/src/animals';

  let { animal, mood = 'idle', size = 72, flip = false }: {
    animal: AnimalId;
    mood?: 'idle' | 'attack' | 'hit' | 'happy' | 'sad';
    size?: number;
    flip?: boolean;
  } = $props();

  const C: Record<AnimalId, { body: string; inner: string; dark: string }> = {
    katze: { body: '#ffc9a3', inner: '#ffe7d6', dark: '#8a5a44' },
    hase: { body: '#f4ecff', inner: '#ffd6e5', dark: '#7a6a8a' },
    fuchs: { body: '#ffab6e', inner: '#fff4ea', dark: '#7a4a2a' },
    igel: { body: '#d9b99b', inner: '#fbe9d8', dark: '#6b4b33' },
    pinguin: { body: '#5d6b8a', inner: '#ffffff', dark: '#2e3650' },
    panda: { body: '#ffffff', inner: '#ffffff', dark: '#3b3b46' },
  };
  const c = $derived(C[animal]);
</script>

<svg
  class="animal mood-{mood}"
  class:flip
  width={size}
  height={size}
  viewBox="0 0 100 100"
  role="img"
  aria-label={animal}
>
  <g class="bob">
    <!-- Ohren / Stacheln -->
    {#if animal === 'katze'}
      <path d="M20 40 L26 10 L44 28 Z" fill={c.body} /><path d="M80 40 L74 10 L56 28 Z" fill={c.body} />
      <path d="M26 34 L28 18 L38 28 Z" fill="#ffb3c6" /><path d="M74 34 L72 18 L62 28 Z" fill="#ffb3c6" />
    {:else if animal === 'hase'}
      <ellipse cx="36" cy="18" rx="9" ry="22" fill={c.body} /><ellipse cx="64" cy="18" rx="9" ry="22" fill={c.body} />
      <ellipse cx="36" cy="20" rx="4.5" ry="15" fill={c.inner} /><ellipse cx="64" cy="20" rx="4.5" ry="15" fill={c.inner} />
    {:else if animal === 'fuchs'}
      <path d="M16 44 L22 8 L44 30 Z" fill={c.body} /><path d="M84 44 L78 8 L56 30 Z" fill={c.body} />
      <path d="M23 34 L25 16 L36 28 Z" fill={c.dark} /><path d="M77 34 L75 16 L64 28 Z" fill={c.dark} />
    {:else if animal === 'igel'}
      {#each Array(9) as _, i}
        <path d="M50 52 L{50 + 44 * Math.cos(Math.PI * (0.95 + i * 0.1375))} {52 + 44 * Math.sin(Math.PI * (0.95 + i * 0.1375))} L{50 + 34 * Math.cos(Math.PI * (1.02 + i * 0.1375))} {52 + 34 * Math.sin(Math.PI * (1.02 + i * 0.1375))} Z" fill={c.dark} />
      {/each}
    {:else if animal === 'panda'}
      <circle cx="24" cy="26" r="11" fill={c.dark} /><circle cx="76" cy="26" r="11" fill={c.dark} />
    {:else if animal === 'pinguin'}
      <!-- keine Ohren -->
    {/if}

    <!-- Kopf -->
    <ellipse cx="50" cy="56" rx="36" ry="32" fill={c.body} stroke={animal === 'panda' ? '#e6e6ee' : 'none'} stroke-width="1.5" />
    {#if animal === 'pinguin'}
      <path d="M50 34 C28 34 22 58 28 72 C34 86 66 86 72 72 C78 58 72 34 50 34 Z" fill={c.inner} />
    {:else if animal === 'fuchs'}
      <path d="M14 60 C30 62 40 70 50 84 C60 70 70 62 86 60 C80 80 64 88 50 88 C36 88 20 80 14 60 Z" fill={c.inner} />
    {:else if animal !== 'panda'}
      <ellipse cx="50" cy="68" rx="20" ry="14" fill={c.inner} />
    {/if}

    <!-- Augen -->
    {#if animal === 'panda'}
      <ellipse cx="36" cy="52" rx="9" ry="11" fill={c.dark} transform="rotate(-20 36 52)" />
      <ellipse cx="64" cy="52" rx="9" ry="11" fill={c.dark} transform="rotate(20 64 52)" />
    {/if}
    {#if mood === 'hit' || mood === 'sad'}
      <path d="M31 50 L41 56 M31 56 L41 50" stroke={animal === 'panda' ? '#fff' : '#3b3b46'} stroke-width="3" stroke-linecap="round" />
      <path d="M59 50 L69 56 M59 56 L69 50" stroke={animal === 'panda' ? '#fff' : '#3b3b46'} stroke-width="3" stroke-linecap="round" />
    {:else if mood === 'happy' || mood === 'attack'}
      <path d="M30 55 Q36 47 42 55" stroke={animal === 'panda' ? '#fff' : '#3b3b46'} stroke-width="3.5" fill="none" stroke-linecap="round" />
      <path d="M58 55 Q64 47 70 55" stroke={animal === 'panda' ? '#fff' : '#3b3b46'} stroke-width="3.5" fill="none" stroke-linecap="round" />
    {:else}
      <circle cx="36" cy="53" r="5" fill={animal === 'panda' ? '#fff' : '#3b3b46'} />
      <circle cx="64" cy="53" r="5" fill={animal === 'panda' ? '#fff' : '#3b3b46'} />
      <circle cx="37.5" cy="51" r="1.8" fill={animal === 'panda' ? '#3b3b46' : '#fff'} />
      <circle cx="65.5" cy="51" r="1.8" fill={animal === 'panda' ? '#3b3b46' : '#fff'} />
    {/if}

    <!-- Bäckchen -->
    <ellipse cx="24" cy="66" rx="6" ry="4" fill="#ff9fb8" opacity="0.6" />
    <ellipse cx="76" cy="66" rx="6" ry="4" fill="#ff9fb8" opacity="0.6" />

    <!-- Nase / Schnabel / Mund -->
    {#if animal === 'pinguin'}
      <path d="M44 62 L56 62 L50 70 Z" fill="#ffb347" />
    {:else}
      <ellipse cx="50" cy="63" rx="4" ry="3" fill={animal === 'hase' ? '#ff9fb8' : c.dark} />
      {#if mood === 'sad' || mood === 'hit'}
        <path d="M44 73 Q50 68 56 73" stroke="#3b3b46" stroke-width="2.5" fill="none" stroke-linecap="round" />
      {:else}
        <path d="M44 68 Q47 72 50 68 Q53 72 56 68" stroke="#3b3b46" stroke-width="2.5" fill="none" stroke-linecap="round" />
      {/if}
    {/if}
    {#if animal === 'katze'}
      <path d="M14 62 L30 64 M14 68 L30 67 M86 62 L70 64 M86 68 L70 67" stroke="#8a5a44" stroke-width="1.5" stroke-linecap="round" opacity="0.6" />
    {/if}
  </g>
</svg>

<style>
  .animal { overflow: visible; display: block; }
  .flip { transform: scaleX(-1); }
  .bob { transform-origin: 50px 90px; animation: bob 2.4s ease-in-out infinite; }
  .mood-attack .bob { animation: lunge 0.45s ease-out; }
  .flip.mood-attack .bob { animation: lunge 0.45s ease-out; }
  .mood-hit .bob { animation: shake 0.4s ease-in-out; }
  .mood-happy .bob { animation: hop 0.6s ease-out; }
  @keyframes bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-2px) scaleY(1.02) } }
  @keyframes lunge { 0% { transform: translateX(0) } 40% { transform: translateX(14px) rotate(6deg) scale(1.08) } 100% { transform: translateX(0) } }
  @keyframes shake { 0%, 100% { transform: translateX(0) } 20% { transform: translateX(-6px) rotate(-5deg) } 40% { transform: translateX(6px) rotate(5deg) } 60% { transform: translateX(-4px) } 80% { transform: translateX(3px) } }
  @keyframes hop { 0%, 100% { transform: translateY(0) } 40% { transform: translateY(-10px) scale(1.05) } }
  @media (prefers-reduced-motion: reduce) { .bob { animation: none !important; } }
</style>
