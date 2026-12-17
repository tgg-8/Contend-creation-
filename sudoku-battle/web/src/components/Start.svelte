<script lang="ts">
  import Monster from './Monster.svelte';
  import Heart from './Heart.svelte';
  import CoinBadge from './CoinBadge.svelte';
  import { me } from '../lib/profile.svelte';
  import { ROOM_CODE_ALPHABET, isRoomCode } from '../../../shared/src/protocol';
  import { isBossStage } from '../../../shared/src/progress';
  import { BALANCE } from '../../../shared/src/balance';
  import type { MonsterId } from '../../../shared/src/monsters';

  let { onCreate, onJoin, onNav, busy, error }: {
    onCreate: () => void;
    onJoin: (code: string) => void;
    onNav: (page: 'sammlung' | 'automat' | 'abenteuer') => void;
    busy: boolean;
    error: string | null;
  } = $props();

  let code = $state('');
  const clean = (s: string) => [...s.toUpperCase()].filter((c) => ROOM_CODE_ALPHABET.includes(c)).join('').slice(0, 4);
  const p = $derived(me.view?.profile);
  const mine = $derived<MonsterId>(p?.selected ?? 'blubb');
  const buddy = $derived<MonsterId>((p && (Object.keys(p.monsters) as MonsterId[]).find((m) => m !== mine)) || 'glimmi');
  const stage = $derived(p?.adventure.stage ?? 1);
  const canPull = $derived((p?.coins ?? 0) >= BALANCE.gacha.cost);
</script>

<main>
  <div class="top"><CoinBadge coins={p?.coins} /></div>
  <div class="hero">
    <Monster monster={mine} size={104} />
    <div class="heart"><Heart size={36} /></div>
    <Monster monster={buddy} size={104} flip />
  </div>
  <h1>Sudoku Battle</h1>
  <p class="muted sub">Löst eure Sudokus – und lasst eure Monsterchen kämpfen.</p>

  <div class="card actions">
    <button class="btn adv" onclick={() => onNav('abenteuer')}>
      Abenteuer
      <small>Stufe {stage}{isBossStage(stage) ? ' · Boss!' : ''}</small>
    </button>
    <button class="btn" onclick={onCreate} disabled={busy}>{busy ? 'Einen Moment …' : 'Duell erstellen'}</button>
    <div class="or muted">oder mit Code beitreten</div>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        if (isRoomCode(code)) onJoin(code);
      }}
    >
      <input
        aria-label="Raumcode"
        placeholder="CODE"
        value={code}
        oninput={(e) => (code = clean(e.currentTarget.value))}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        inputmode="text"
      />
      <button class="btn secondary" type="submit" disabled={!isRoomCode(code)}>Beitreten</button>
    </form>
    {#if error}<p class="error">{error}</p>{/if}
  </div>

  <nav>
    <button class="tile" onclick={() => onNav('sammlung')}>
      <Monster monster="wuschel" size={46} />
      <span>Meine Monster</span>
    </button>
    <button class="tile" onclick={() => onNav('automat')}>
      <svg width="46" height="44" viewBox="0 0 46 44" aria-hidden="true">
        <circle cx="23" cy="16" r="14" fill="#e9f6ff" stroke="#3a2320" stroke-width="2.5" />
        <circle cx="17" cy="18" r="5" fill="#ff8fab" /><circle cx="28" cy="13" r="5" fill="#a993ff" /><circle cx="27" cy="22" r="4.5" fill="#6fd6aa" />
        <rect x="9" y="27" width="28" height="15" rx="4" fill="#ff8fab" stroke="#3a2320" stroke-width="2.5" />
        <circle cx="23" cy="34.5" r="3.5" fill="#ffc94d" stroke="#3a2320" stroke-width="2" />
      </svg>
      <span>Gacha-Automat</span>
      {#if canPull}<em class="dot">!</em>{/if}
    </button>
  </nav>
</main>

<style>
  main { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px 20px; gap: 10px; text-align: center; }
  .top { position: absolute; top: calc(env(safe-area-inset-top) + 12px); right: 14px; }
  .hero { display: flex; align-items: flex-end; gap: 4px; }
  .heart { animation: beat 1.2s ease-in-out infinite; margin-bottom: 30px; }
  @keyframes beat { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.25); } }
  h1 { font-size: 2.3rem; letter-spacing: 0.02em; color: var(--pink-deep); }
  .sub { margin: 0 0 8px; }
  .actions { display: flex; flex-direction: column; gap: 12px; width: min(380px, 100%); }
  .adv { background: var(--lav); box-shadow: 0 4px 0 #8a72e6; display: flex; flex-direction: column; line-height: 1.15; }
  .adv small { font-size: 0.8rem; opacity: 0.9; }
  .or { font-size: 0.9rem; }
  form { display: flex; gap: 8px; }
  input {
    flex: 1; min-width: 0; font-size: 1.5rem; font-weight: 800; letter-spacing: 0.3em; text-align: center;
    border: 2px solid var(--line); border-radius: 14px; padding: 8px; background: var(--cream); text-transform: uppercase;
  }
  input:focus { outline: none; border-color: var(--lav); }
  .error { color: var(--red); font-weight: 700; margin: 0; }
  nav { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; width: min(380px, 100%); }
  .tile { position: relative; background: white; border-radius: var(--radius); box-shadow: var(--shadow); padding: 10px 6px; display: flex; flex-direction: column; align-items: center; gap: 4px; font-weight: 800; min-height: 96px; justify-content: center; }
  .dot { position: absolute; top: 6px; right: 8px; background: var(--pink-deep); color: white; font-style: normal; width: 22px; height: 22px; border-radius: 50%; font-size: 0.85rem; line-height: 22px; }
</style>
