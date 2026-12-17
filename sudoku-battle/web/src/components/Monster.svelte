<script lang="ts">
  /** Selbst gezeichnetes Monsterchen. mood steuert Gesicht und kleine Animation. */
  import { monsterSvg, type Mood } from '../lib/monsterArt';
  import { monsterById, type MonsterId } from '../../../shared/src/monsters';

  let { monster, mood = 'idle', size = 72, flip = false, hue = 0, boss = false, locked = false }: {
    monster: MonsterId;
    mood?: Mood;
    size?: number;
    flip?: boolean;
    hue?: number;
    boss?: boolean;
    locked?: boolean;
  } = $props();

  const svg = $derived(monsterSvg(monster, mood, { boss }));
  const filter = $derived(locked ? 'brightness(0) opacity(0.22)' : hue ? `hue-rotate(${hue}deg)` : 'none');
</script>

<span
  class="monster mood-{mood}"
  class:flip
  style="width: {size}px; height: {size * (170 / 180)}px; filter: {filter}"
  role="img"
  aria-label={locked ? 'unbekanntes Monster' : monsterById(monster).label}
>
  <span class="bob">{@html svg}</span>
</span>

<style>
  .monster { display: inline-block; flex: none; }
  .monster :global(svg) { width: 100%; height: 100%; display: block; overflow: visible; }
  .bob { display: block; width: 100%; height: 100%; transform-origin: 50% 92%; animation: bob 2.4s ease-in-out infinite; }
  .flip { transform: scaleX(-1); }
  .mood-attack .bob { animation: lunge 0.45s ease-out; }
  .mood-hit .bob { animation: shake 0.4s ease-in-out; }
  .mood-happy .bob { animation: hop 0.6s ease-out; }
  @keyframes bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-2%) scaleY(1.02) } }
  @keyframes lunge { 0% { transform: translateX(0) } 40% { transform: translateX(16%) rotate(6deg) scale(1.08) } 100% { transform: translateX(0) } }
  @keyframes shake { 0%, 100% { transform: translateX(0) } 20% { transform: translateX(-7%) rotate(-5deg) } 40% { transform: translateX(7%) rotate(5deg) } 60% { transform: translateX(-4%) } 80% { transform: translateX(3%) } }
  @keyframes hop { 0%, 100% { transform: translateY(0) } 40% { transform: translateY(-12%) scale(1.05) } }
  @media (prefers-reduced-motion: reduce) { .bob { animation: none !important; } }
</style>
