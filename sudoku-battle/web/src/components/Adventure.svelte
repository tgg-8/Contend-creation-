<script lang="ts">
  import Monster from './Monster.svelte';
  import CoinBadge from './CoinBadge.svelte';
  import Game from './Game.svelte';
  import { conn, connectAdventure, send } from '../lib/net.svelte';
  import { me, refreshProfile, setDifficulty } from '../lib/profile.svelte';
  import { ABILITY_INFO, monsterById } from '../../../shared/src/monsters';
  import { DIFFICULTIES, type Difficulty } from '../../../shared/src/grid';
  import { BALANCE } from '../../../shared/src/balance';

  let { onBack, onCollection }: { onBack: () => void; onCollection: () => void } = $props();

  const DIFF_LABEL: Record<Difficulty, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer', experte: 'Experte' };
  const view = $derived(me.view);
  const p = $derived(view?.profile);
  const enemy = $derived(view?.enemy);
  const mine = $derived(p ? p.monsters[p.selected] : null);
  const r = $derived(enemy?.boss ? BALANCE.rewards.adventure.boss : BALANCE.rewards.adventure.win);

  // Verbinden, sobald das Profil da ist (ein pausierter Kampf läuft dann weiter).
  let connected = false;
  $effect(() => {
    if (me.code && !connected) {
      connected = true;
      connectAdventure(me.code);
    }
  });

  let dismissed = $state(false);
  let starting = $state(false);
  const room = $derived(conn.code === 'ABENTEUER' ? conn.room : null);
  $effect(() => {
    if (room?.phase === 'playing') {
      dismissed = false;
      starting = false;
    }
  });
  const inGame = $derived(!!room?.game && room.phase !== 'lobby' && !(room.phase === 'finished' && dismissed));

  function start() {
    starting = true;
    send({ t: 'adv-start' });
    setTimeout(() => (starting = false), 4000);
  }
  function overview() {
    dismissed = true;
    refreshProfile();
  }
  let diffError = $state<string | null>(null);
  async function pickDiff(d: Difficulty) {
    diffError = null;
    try {
      await setDifficulty(d);
    } catch (e) {
      diffError = (e as Error).message;
    }
  }
</script>

{#if inGame && room}
  <Game {room} onLeave={onBack} onNext={start} onOverview={overview} />
{:else}
  <main>
    <header>
      <button class="back" onclick={onBack} aria-label="Zurück">‹</button>
      <h1>Abenteuer</h1>
      <CoinBadge coins={p?.coins} />
    </header>

    {#if !p || !enemy || !mine}
      <div class="card center">{me.error ?? 'Lade …'}</div>
    {:else}
      <section class="card arena" class:boss={enemy.boss}>
        <div class="stage-label">
          {#if enemy.boss}<span class="bossbadge">Boss</span>{/if}
          Stufe {enemy.stage}
        </div>
        <div class="versus">
          <div class="side">
            <Monster monster={p.selected} size={108} />
            <strong>{mine.nickname}</strong>
            <span class="lv">Lv. {mine.level}</span>
          </div>
          <span class="vs">VS</span>
          <div class="side">
            <Monster monster={enemy.monster} size={enemy.boss ? 124 : 108} hue={enemy.hue} boss={enemy.boss} flip />
            <strong>{enemy.name}</strong>
            <span class="lv">Lv. {enemy.level}</span>
          </div>
        </div>
        <p class="muted small">
          Deine Fähigkeit: <b>{ABILITY_INFO[monsterById(p.selected).ability].name}</b>.
          Der Gegner greift im Takt an – er passt sich deinem Tempo an.
        </p>
        <button class="btn big" onclick={start} disabled={starting || conn.status !== 'open'}>
          {starting ? 'Los geht’s …' : conn.status === 'open' ? 'Kämpfen!' : 'Verbinde …'}
        </button>
        <p class="muted small">
          Sieg: +{r.coins} {r.coins === 1 ? 'Coin' : 'Coins'}, +{r.xp} EP
        </p>
      </section>

      <section class="card">
        <h2>Sudoku-Schwierigkeit</h2>
        <div class="chips">
          {#each DIFFICULTIES as d}
            <button class="chip" class:active={p.adventure.difficulty === d} onclick={() => pickDiff(d)}>{DIFF_LABEL[d]}</button>
          {/each}
        </div>
        {#if diffError}<p class="error">{diffError}</p>{/if}
        <p class="muted small">Schwerere Sudokus sind langsamer – der Gegner wird dann auch gemütlicher.</p>
      </section>

      <div class="row">
        <button class="btn secondary" onclick={onCollection}>Monster wechseln</button>
        <span class="muted">Beste Stufe: {p.adventure.best}</span>
      </div>
      {#if conn.error}<p class="error">{conn.error}</p>{/if}
    {/if}
  </main>
{/if}

<style>
  main { max-width: 560px; margin: 0 auto; padding: 12px 12px 40px; display: flex; flex-direction: column; gap: 12px; }
  header { display: flex; align-items: center; gap: 10px; }
  header h1 { flex: 1; font-size: 1.4rem; }
  .back { background: none; font-size: 2rem; width: 44px; height: 44px; color: var(--ink-soft); }
  .center { text-align: center; }
  .arena { text-align: center; display: flex; flex-direction: column; gap: 10px; align-items: center; background: linear-gradient(#fff, #fff3e6); }
  .arena.boss { border: 3px solid #f0a028; background: linear-gradient(#fff6e0, #ffe2b8); }
  .stage-label { font-weight: 900; font-size: 1.3rem; color: var(--pink-deep); display: flex; gap: 8px; align-items: center; }
  .bossbadge { background: #f0a028; color: white; font-size: 0.85rem; padding: 2px 10px; border-radius: 999px; }
  .versus { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; }
  .side { flex: 1; display: flex; flex-direction: column; align-items: center; min-width: 0; }
  .side strong { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lv { font-size: 0.8rem; font-weight: 800; background: var(--lav-soft); padding: 1px 10px; border-radius: 999px; }
  .vs { font-weight: 900; color: var(--lav); font-size: 1.4rem; }
  .small { font-size: 0.85rem; margin: 0; }
  .big { min-width: 220px; font-size: 1.25rem; }
  h2 { font-size: 1.1rem; margin-bottom: 8px; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .chip { background: var(--lav-soft); border-radius: 999px; padding: 10px 14px; font-weight: 700; min-height: 44px; }
  .chip.active { background: var(--lav); color: white; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .error { color: var(--red); font-weight: 700; margin: 6px 0 0; }
</style>
