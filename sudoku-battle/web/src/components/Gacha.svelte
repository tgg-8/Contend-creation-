<script lang="ts">
  import Monster from './Monster.svelte';
  import CoinBadge from './CoinBadge.svelte';
  import { me, pullCapsule, refreshProfile } from '../lib/profile.svelte';
  import { play } from '../lib/sound';
  import { RARITY_COLOR } from '../lib/rarity';
  import { MONSTERS, RARITY_LABEL, RARITY_ORDER, monsterById } from '../../../shared/src/monsters';
  import { BALANCE } from '../../../shared/src/balance';
  import type { PullResult } from '../../../shared/src/progress';

  let { onBack, onCollection }: { onBack: () => void; onCollection: () => void } = $props();

  refreshProfile();
  const p = $derived(me.view?.profile);
  const cost = BALANCE.gacha.cost;
  const canPull = $derived((p?.coins ?? 0) >= cost);

  type Phase = 'bereit' | 'dreht' | 'faellt' | 'zu' | 'offen';
  let phase = $state<Phase>('bereit');
  let result = $state<PullResult | null>(null);
  let error = $state<string | null>(null);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function pull() {
    if (!canPull || (phase !== 'bereit' && phase !== 'offen')) return;
    error = null;
    result = null;
    phase = 'dreht';
    play('tipp');
    try {
      const [res] = await Promise.all([pullCapsule(), wait(900)]);
      result = res;
      phase = 'faellt';
      play('schild');
      await wait(700);
      phase = 'zu';
    } catch (e) {
      error = (e as Error).message;
      phase = 'bereit';
    }
  }
  function openCapsule() {
    if (phase !== 'zu') return;
    phase = 'offen';
    play(result?.isNew ? 'sieg' : 'heilen');
  }

  const capColor = $derived(result ? RARITY_COLOR[monsterById(result.monster).rarity].badge : '#ff8fab');
  const totalWeight = Object.values(BALANCE.rarities).reduce((s, r) => s + r.weight, 0);
  const dome = [
    { x: 62, y: 70, c: '#ff8fab' }, { x: 92, y: 58, c: '#a993ff' }, { x: 122, y: 72, c: '#6fd6aa' },
    { x: 76, y: 98, c: '#ffc94d' }, { x: 108, y: 96, c: '#7cc6fe' }, { x: 136, y: 100, c: '#ff8fab' },
    { x: 58, y: 116, c: '#a993ff' }, { x: 92, y: 122, c: '#6fd6aa' }, { x: 124, y: 124, c: '#ffc94d' },
  ];
</script>

<main>
  <header>
    <button class="back" onclick={onBack} aria-label="Zurück">‹</button>
    <h1>Gacha-Automat</h1>
    <CoinBadge coins={p?.coins} />
  </header>

  <div class="machine-wrap">
    <svg class="machine {phase}" viewBox="0 0 200 250" aria-hidden="true">
      <ellipse cx="100" cy="242" rx="70" ry="6" fill="rgba(80,40,10,.15)" />
      <rect x="40" y="140" width="120" height="98" rx="16" fill="#ff8fab" stroke="#3a2320" stroke-width="5" />
      <rect x="52" y="190" width="44" height="34" rx="8" fill="#5b3b52" stroke="#3a2320" stroke-width="4" />
      <circle class="dome-glass" cx="100" cy="92" r="66" fill="#eaf6ff" stroke="#3a2320" stroke-width="5" />
      <g class="caps">
        {#each dome as d, i}
          <g style="--i: {i}" class="cap">
            <circle cx={d.x} cy={d.y} r="13" fill={d.c} stroke="#3a2320" stroke-width="3" />
            <path d="M{d.x - 13} {d.y} A13 13 0 0 0 {d.x + 13} {d.y}Z" fill="#fff" stroke="#3a2320" stroke-width="3" />
          </g>
        {/each}
      </g>
      <ellipse cx="78" cy="62" rx="12" ry="20" fill="#fff" opacity=".6" transform="rotate(30 78 62)" />
      <rect x="80" y="150" width="40" height="12" rx="6" fill="#fff3c4" stroke="#3a2320" stroke-width="3" />
      <g class="knob">
        <circle cx="134" cy="200" r="17" fill="#ffc94d" stroke="#3a2320" stroke-width="4" />
        <rect x="129" y="186" width="10" height="28" rx="5" fill="#fff3c4" stroke="#3a2320" stroke-width="3" />
      </g>
    </svg>
    {#if phase === 'faellt' || phase === 'zu'}
      <button class="capsule {phase}" style="--cap: {capColor}" onclick={openCapsule} aria-label="Kapsel öffnen">
        <span class="top"></span><span class="bottom"></span>
      </button>
    {/if}
  </div>

  {#if phase === 'zu'}
    <p class="hint">Tippe auf die Kapsel!</p>
  {:else}
    <button class="btn pull" onclick={pull} disabled={!canPull || phase === 'dreht' || phase === 'faellt'}>
      Kapsel ziehen · {cost} Coins
    </button>
    {#if !canPull && phase === 'bereit'}
      <p class="muted center">Noch {Math.max(0, cost - (p?.coins ?? 0))} Coins. Coins gibt es für jeden Kampf – im Duell und im Abenteuer.</p>
    {/if}
  {/if}
  {#if error}<p class="error">{error}</p>{/if}

  <section class="card odds">
    <h2>Was steckt drin?</h2>
    {#each RARITY_ORDER as r}
      <div class="odd">
        <span class="badge" style="background: {RARITY_COLOR[r].badge}">{RARITY_LABEL[r]}</span>
        <span class="pct">{Math.round((BALANCE.rarities[r].weight / totalWeight) * 100)} %</span>
        <span class="names">{MONSTERS.filter((m) => m.rarity === r).map((m) => m.label).join(', ')}</span>
      </div>
    {/each}
    <p class="muted small">Doppelt gezogen? Dann bekommt dieses Monster {BALANCE.rewards.duplicateXp} EP.</p>
  </section>
</main>

{#if phase === 'offen' && result}
  {@const def = monsterById(result.monster)}
  {@const c = RARITY_COLOR[def.rarity]}
  <div class="reveal" style="--g: {c.glow}; --b: {c.badge}">
    <div class="rays"></div>
    <div class="card box">
      <span class="badge" style="background: {c.badge}">{RARITY_LABEL[def.rarity]}</span>
      <div class="pop"><Monster monster={result.monster} size={170} mood="happy" /></div>
      {#if result.isNew}
        <h2>Neu: {def.label}!</h2>
        <p class="muted">Willkommen in deiner Sammlung.</p>
      {:else}
        <h2>{def.label} – schon da!</h2>
        <p class="muted">+{result.xp} EP{result.levelAfter > result.levelBefore ? ` · Level ${result.levelBefore} → ${result.levelAfter}!` : ''}</p>
      {/if}
      <div class="actions">
        <button class="btn" onclick={pull} disabled={!canPull}>Nochmal</button>
        <button class="btn secondary" onclick={() => { phase = 'bereit'; onCollection(); }}>Sammlung</button>
      </div>
      <button class="link" onclick={() => (phase = 'bereit')}>Schließen</button>
    </div>
  </div>
{/if}

<style>
  main { max-width: 560px; margin: 0 auto; padding: 12px 12px 40px; display: flex; flex-direction: column; gap: 12px; align-items: stretch; }
  header { display: flex; align-items: center; gap: 10px; }
  header h1 { flex: 1; font-size: 1.4rem; }
  .back { background: none; font-size: 2rem; width: 44px; height: 44px; color: var(--ink-soft); }
  .machine-wrap { position: relative; width: min(260px, 70vw); margin: 0 auto; }
  .machine { width: 100%; display: block; overflow: visible; }
  .machine .knob { transform-origin: 134px 200px; transition: transform 0.8s ease-in-out; }
  .machine.dreht .knob { transform: rotate(360deg); }
  .machine.dreht .cap { animation: jiggle 0.25s ease-in-out infinite alternate; animation-delay: calc(var(--i) * -0.07s); transform-box: fill-box; transform-origin: center; }
  @keyframes jiggle { from { transform: translate(-3px, 2px) rotate(-12deg); } to { transform: translate(3px, -3px) rotate(12deg); } }
  .capsule { position: absolute; left: 30%; top: 75%; width: 18%; aspect-ratio: 1; border-radius: 50%; padding: 0; background: none; border: 4px solid #3a2320; overflow: hidden; display: flex; flex-direction: column; }
  .capsule .top { flex: 1; background: var(--cap); }
  .capsule .bottom { flex: 1; background: #fff; border-top: 3px solid #3a2320; }
  .capsule.faellt { animation: drop 0.7s cubic-bezier(0.3, 0, 0.7, 1.4); }
  .capsule.zu { animation: wobble 0.9s ease-in-out infinite; transform-origin: 50% 90%; }
  @keyframes drop { from { transform: translateY(-260%) scale(0.6); } to { transform: none; } }
  @keyframes wobble { 0%, 100% { transform: rotate(0); } 20% { transform: rotate(-14deg); } 40% { transform: rotate(12deg); } 60% { transform: rotate(-6deg); } }
  .pull { align-self: center; min-width: 240px; }
  .hint { text-align: center; font-weight: 900; color: var(--pink-deep); font-size: 1.2rem; margin: 6px 0; animation: beat 1s ease-in-out infinite; }
  @keyframes beat { 50% { transform: scale(1.08); } }
  .center { text-align: center; margin: 0; }
  .error { color: var(--red); font-weight: 700; text-align: center; margin: 0; }
  .odds h2 { font-size: 1.1rem; margin-bottom: 8px; }
  .odd { display: grid; grid-template-columns: 86px 44px 1fr; gap: 8px; align-items: center; padding: 4px 0; font-size: 0.9rem; }
  .badge { color: white; font-weight: 800; font-size: 0.78rem; padding: 2px 10px; border-radius: 999px; text-align: center; }
  .pct { font-weight: 800; text-align: right; }
  .small { font-size: 0.85rem; margin: 8px 0 0; }
  .reveal { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(58, 35, 32, 0.55); overflow: hidden; }
  .rays { position: absolute; width: 180vmax; height: 180vmax; background: repeating-conic-gradient(from 0deg, var(--g) 0deg 10deg, transparent 10deg 20deg); opacity: 0.55; animation: spin 14s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .box { position: relative; width: min(380px, 100%); text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; border: 4px solid var(--b); }
  .box h2 { color: var(--pink-deep); }
  .box p { margin: 0; }
  .pop { animation: popin 0.6s cubic-bezier(0.3, 1.6, 0.6, 1); }
  @keyframes popin { from { transform: scale(0.2) rotate(-20deg); opacity: 0; } to { transform: none; opacity: 1; } }
  .actions { display: flex; gap: 10px; width: 100%; margin-top: 8px; }
  .actions .btn { flex: 1; }
  .link { background: none; color: var(--ink-soft); text-decoration: underline; min-height: 40px; }
  @media (prefers-reduced-motion: reduce) { .rays, .capsule, .cap { animation: none !important; } }
</style>
