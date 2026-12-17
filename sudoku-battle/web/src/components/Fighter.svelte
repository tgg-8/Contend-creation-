<script lang="ts">
  import Animal from './Animal.svelte';
  import type { PublicPlayer } from '../../../shared/src/view';

  type Popup = { id: number; text: string; kind: 'dmg' | 'heal' | 'info' | 'block' };
  let { player, mood, popups, color, flip = false, label }: {
    player: PublicPlayer; mood: 'idle' | 'attack' | 'hit' | 'happy' | 'sad'; popups: Popup[]; color: string; flip?: boolean; label: string;
  } = $props();
  const pct = $derived(Math.max(0, (player.hp / player.maxHp) * 100));
</script>

<div class="fighter" class:flip style="--c: {color}">
  <div class="pic">
    <Animal animal={player.animal} {mood} size={64} flip={flip} />
    {#if player.shield > 0}<div class="bubble"></div>{/if}
    <div class="pops">
      {#each popups as p (p.id)}<span class="pop {p.kind}">{p.text}</span>{/each}
    </div>
  </div>
  <div class="info">
    <div class="names"><strong>{player.animalName}</strong><span class="muted">{label}</span></div>
    <div class="bar" role="meter" aria-valuenow={player.hp} aria-valuemin="0" aria-valuemax={player.maxHp} aria-label="Lebenspunkte">
      <div class="fill" class:low={pct < 30} style="width: {pct}%"></div>
      <span>{player.hp} / {player.maxHp}</span>
    </div>
    <div class="badges">
      {#if player.shield > 0}<span class="b shield">Schild {player.shield}</span>{/if}
      {#if player.doubleNext}<span class="b double">×2</span>{/if}
      {#if player.weakened}<span class="b weak">geschwächt</span>{/if}
      {#if player.poisoned}<span class="b poison">vergiftet</span>{/if}
    </div>
  </div>
</div>

<style>
  .fighter { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; }
  .fighter.flip { flex-direction: row-reverse; text-align: right; }
  .pic { position: relative; flex: none; }
  .bubble { position: absolute; inset: -4px; border-radius: 50%; border: 3px solid #7cc6fe; background: rgba(124, 198, 254, 0.15); animation: pulse 1.6s ease-in-out infinite; pointer-events: none; }
  @keyframes pulse { 50% { transform: scale(1.06); } }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .names { display: flex; flex-direction: column; line-height: 1.1; overflow: hidden; }
  .names strong, .names span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .names span { font-size: 0.75rem; }
  .bar { position: relative; height: 18px; border-radius: 999px; background: #f1e8ee; overflow: hidden; }
  .fill { position: absolute; inset: 0 auto 0 0; background: var(--c); border-radius: 999px; transition: width 0.35s ease-out; }
  .flip .fill { inset: 0 0 0 auto; }
  .fill.low { background: var(--red); }
  .bar span { position: relative; font-size: 0.72rem; font-weight: 800; padding: 0 8px; line-height: 18px; color: var(--ink); }
  .badges { display: flex; gap: 4px; flex-wrap: wrap; min-height: 18px; }
  .flip .badges { justify-content: flex-end; }
  .b { font-size: 0.68rem; font-weight: 800; padding: 1px 6px; border-radius: 999px; color: white; }
  .shield { background: #7cc6fe; } .double { background: #ffb36b; } .weak { background: #b6a6e0; } .poison { background: #7dc95a; }
  .pops { position: absolute; left: 50%; top: 0; pointer-events: none; }
  .pop { position: absolute; left: 0; transform: translateX(-50%); font-weight: 900; font-size: 1.15rem; white-space: nowrap; animation: rise 1.1s ease-out forwards; text-shadow: 0 2px 0 white, 0 -1px 0 white, 1px 0 0 white, -1px 0 0 white; }
  .pop.dmg { color: var(--red); } .pop.heal { color: #2fb57d; } .pop.info { color: var(--lav); font-size: 0.85rem; } .pop.block { color: #3d9de0; font-size: 0.85rem; }
  @keyframes rise { 0% { opacity: 0; transform: translate(-50%, 6px) scale(0.6); } 20% { opacity: 1; transform: translate(-50%, -8px) scale(1.15); } 100% { opacity: 0; transform: translate(-50%, -38px) scale(1); } }
</style>
