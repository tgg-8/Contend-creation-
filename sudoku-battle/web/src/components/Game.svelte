<script lang="ts">
  import { onMount } from 'svelte';
  import Fighter from './Fighter.svelte';
  import PathTrack from './PathTrack.svelte';
  import Board from './Board.svelte';
  import NumPad from './NumPad.svelte';
  import Finish from './Finish.svelte';
  import Heart from './Heart.svelte';
  import { send, onEvents } from '../lib/net.svelte';
  import { play, setSound, soundOn } from '../lib/sound';
  import { effectText } from '../lib/tiles';
  import { peersOf } from '../../../shared/src/grid';
  import { ABILITY_INFO } from '../../../shared/src/monsters';
  import { BALANCE } from '../../../shared/src/balance';
  import type { RoomView } from '../../../shared/src/protocol';
  import type { GameEvent, PlayerIndex } from '../../../shared/src/engine';

  let { room, onLeave, onNext, onOverview }: {
    room: RoomView; onLeave: () => void; onNext?: () => void; onOverview?: () => void;
  } = $props();
  const adventure = $derived(room.mode === 'abenteuer');

  const COLORS = ['#ff8fab', '#a993ff'];
  const game = $derived(room.game!);
  const me = $derived(room.me);
  const opp = $derived((me === 0 ? 1 : 0) as PlayerIndex);
  const board = $derived(game.board.board);
  const given = $derived(game.board.given);

  // ---------- Layout ----------
  let landscape = $state(false);
  let short = $state(false);
  function measure() {
    landscape = window.innerWidth > window.innerHeight * 1.15;
    short = window.innerHeight < 560;
  }
  onMount(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });

  // ---------- Uhr ----------
  let receivedAt = $state(Date.now());
  let baseTime = $state(0);
  let now = $state(Date.now());
  $effect(() => {
    baseTime = game.time;
    receivedAt = Date.now();
  });
  onMount(() => {
    const id = setInterval(() => (now = Date.now()), 500);
    return () => clearInterval(id);
  });
  const liveTime = $derived(baseTime + (room.phase === 'playing' ? Math.max(0, now - receivedAt) : 0));
  const overtime = $derived(liveTime >= BALANCE.combat.overtime.startMin * 60_000);
  let overtimeShown = false;
  $effect(() => {
    if (overtime && !overtimeShown && room.phase === 'playing') {
      overtimeShown = true;
      toast('Verlängerung! Angriffe werden jetzt immer stärker.', true);
    }
  });
  const clock = $derived.by(() => {
    const t = liveTime;
    const s = Math.floor(t / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  // ---------- Notizen (nur auf dem Gerät, überleben Neuladen) ----------
  const sig = $derived(given.map((g, i) => (g ? board[i] : 0)).join(''));
  const notesKey = $derived(`sb:notes:${room.code}:${me}:${sig}`);
  let notes = $state<number[][]>(Array.from({ length: 81 }, () => []));
  let loadedKey = '';
  $effect(() => {
    if (notesKey === loadedKey) return;
    loadedKey = notesKey;
    try {
      const raw = localStorage.getItem(notesKey);
      notes = raw ? JSON.parse(raw) : Array.from({ length: 81 }, () => []);
    } catch {
      notes = Array.from({ length: 81 }, () => []);
    }
    selected = null;
  });
  function saveNotes() {
    try { localStorage.setItem(notesKey, JSON.stringify(notes)); } catch { /* voll */ }
  }
  function clearNotesFor(cell: number, value: number) {
    notes[cell] = [];
    for (const p of peersOf(cell)) notes[p] = notes[p].filter((n) => n !== value);
    saveNotes();
  }

  // ---------- Eingabe ----------
  let selected = $state<number | null>(null);
  let notesMode = $state(false);
  let sound = $state(soundOn());
  let pending: number | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;

  const counts = $derived.by(() => {
    const c = new Array(10).fill(0);
    for (const v of board) c[v]++;
    return c;
  });

  function select(cell: number) {
    selected = cell;
  }
  function digit(d: number) {
    if (room.phase !== 'playing' || selected === null) return;
    const cell = selected;
    if (board[cell] !== 0) return;
    if (notesMode) {
      notes[cell] = notes[cell].includes(d) ? notes[cell].filter((n) => n !== d) : [...notes[cell], d].sort();
      saveNotes();
      play('tipp');
      return;
    }
    if (pending === cell) return; // doppeltes Tippen abfangen
    pending = cell;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => (pending = null), 1500);
    send({ t: 'place', cell, value: d });
  }
  function erase() {
    if (selected !== null && board[selected] === 0) {
      notes[selected] = [];
      saveNotes();
    }
  }
  function hint() {
    if (room.phase !== 'playing') return;
    send({ t: 'hint', cell: selected !== null && board[selected] === 0 ? selected : undefined });
  }
  function toggleSound() {
    sound = !sound;
    setSound(sound);
  }
  function onKey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (/^[1-9]$/.test(e.key)) digit(Number(e.key));
    else if (e.key === 'n' || e.key === 'N') notesMode = !notesMode;
    else if (e.key === 'Backspace' || e.key === 'Delete') erase();
    else if (e.key.startsWith('Arrow')) {
      const s = selected ?? 40;
      const r = Math.floor(s / 9), c = s % 9;
      const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]!;
      selected = ((r + d[0] + 9) % 9) * 9 + ((c + d[1] + 9) % 9);
      e.preventDefault();
    }
  }

  // ---------- Effekte ----------
  type Mood = 'idle' | 'attack' | 'hit' | 'happy' | 'sad';
  type Popup = { id: number; text: string; kind: 'dmg' | 'heal' | 'info' | 'block' };
  let moods = $state<[Mood, Mood]>(['idle', 'idle']);
  let popups = $state<[Popup[], Popup[]]>([[], []]);
  let toasts = $state<{ id: number; text: string; big?: boolean }[]>([]);
  let shots = $state<{ id: number; from: PlayerIndex }[]>([]);
  let bursts = $state<{ id: number; p: PlayerIndex }[]>([]);
  let wrongCell = $state<number | null>(null);
  let wrongTick = $state(0);
  let solvedFlash = $state(0);
  let uid = 0;
  const moodTimers: [ReturnType<typeof setTimeout> | null, ReturnType<typeof setTimeout> | null] = [null, null];

  function setMood(p: PlayerIndex, m: Mood, ms = 500) {
    moods[p] = m;
    if (moodTimers[p]) clearTimeout(moodTimers[p]!);
    moodTimers[p] = setTimeout(() => (moods[p] = 'idle'), ms);
  }
  function pop(p: PlayerIndex, text: string, kind: Popup['kind']) {
    const id = ++uid;
    popups[p] = [...popups[p], { id, text, kind }];
    setTimeout(() => (popups[p] = popups[p].filter((x) => x.id !== id)), 1150);
  }
  function toast(text: string, big = false) {
    const id = ++uid;
    toasts = [...toasts.slice(-2), { id, text, big }];
    setTimeout(() => (toasts = toasts.filter((t) => t.id !== id)), big ? 1800 : 1300);
  }
  function shoot(from: PlayerIndex) {
    const id = ++uid;
    shots = [...shots, { id, from }];
    setTimeout(() => (shots = shots.filter((s) => s.id !== id)), 500);
  }
  function burst(p: PlayerIndex) {
    const id = ++uid;
    bursts = [...bursts, { id, p }];
    setTimeout(() => (bursts = bursts.filter((b) => b.id !== id)), 900);
  }
  const name = (p: PlayerIndex) => (p === me ? 'Du' : adventure ? game.players[p].monsterName : game.players[p].name);
  const STATUS_TEXT = { doppelt: '×2 bereit', gift: 'vergiftet', schwaechen: 'geschwächt', brand: 'brennt!', gelaehmt: 'gelähmt!', verpufft: 'verpufft!', stacheln: 'Stacheln!' };

  function handle(e: GameEvent) {
    switch (e.t) {
      case 'correct':
        if (e.p === me) { clearNotesFor(e.cell, e.value); play('richtig'); }
        break;
      case 'hint':
        if (e.p === me) { clearNotesFor(e.cell, e.value); play('tipp'); }
        break;
      case 'wrong':
        if (e.p === me) {
          wrongCell = e.cell;
          wrongTick++;
          play('falsch');
          pop(me, '3 Felder zurück', 'info');
          setMood(me, 'sad', 700);
        }
        break;
      case 'attack': {
        const target = (e.from === 0 ? 1 : 0) as PlayerIndex;
        if (e.kind !== 'gift') { setMood(e.from, 'attack', 450); shoot(e.from); play('angriff'); }
        if (e.amount > 0) { setMood(target, 'hit', 450); pop(target, `−${e.amount}`, 'dmg'); play('treffer'); }
        if (e.blocked > 0) pop(target, `${e.blocked} geblockt`, 'block');
        if (e.kind === 'finale') toast(`${name(e.from)}: Finale-Angriff!`, true);
        if (e.kind === 'stachel') pop(e.from, 'Stacheln!', 'info');
        if (e.kind === 'doppelt') pop(e.from, 'Doppelt!', 'info');
        break;
      }
      case 'heal':
        if (e.amount > 0) { pop(e.p, `+${e.amount}`, 'heal'); setMood(e.p, 'happy', 600); if (e.p === me) play('heilen'); }
        break;
      case 'shield':
        if (e.amount > 0) { pop(e.p, `+${e.amount} Schild`, 'block'); if (e.p === me) play('schild'); }
        break;
      case 'status':
        pop(e.p, STATUS_TEXT[e.kind], 'info');
        break;
      case 'ability': {
        const pl = game.players[e.p];
        toast(`${pl.monsterName}: ${ABILITY_INFO[e.ability].name}!`, true);
        setMood(e.p, 'attack', 600);
        burst(e.p);
        play('faehigkeit');
        break;
      }
      case 'act':
        pop(e.p, `${e.value} Felder`, 'info');
        break;
      case 'tile':
        if (e.p === me) toast(e.tile === 'ueberraschung' ? `Überraschung: ${effectText(e.effect)}` : effectText(e.effect));
        break;
      case 'lap':
        toast(e.p === me ? 'Runde geschafft! Bonus-Angriff!' : `${name(e.p)} schafft eine Runde!`, true);
        if (e.p === me) play('runde');
        break;
      case 'solved':
        if (e.p === me) { solvedFlash++; toast('Sudoku gelöst! Neues Sudoku kommt …', true); }
        else toast(`${name(e.p)} hat ein Sudoku gelöst!`, true);
        break;
      case 'win':
        play(e.p === me ? 'sieg' : 'niederlage');
        break;
      case 'move':
        break;
    }
  }

  onMount(() =>
    onEvents((events) => {
      pending = null;
      events.forEach((e, i) => (i === 0 ? handle(e) : setTimeout(() => handle(e), i * 160)));
    }),
  );
  // Bei jeder neuen Ansicht ist eine offene Eingabe beantwortet.
  $effect(() => {
    void room;
    pending = null;
  });

  const partnerGone = $derived(!room.seats[opp]?.connected);
</script>

<svelte:window onkeydown={onKey} />

<div class="game" class:landscape class:short class:portrait={!landscape}>
  <div class="side">
    <header class="fighters">
      <Fighter player={game.players[me]} mood={moods[me]} popups={popups[me]} color={COLORS[0]} label={`${game.players[me].name} (du)`} />
      <div class="vs">
        <Heart size={22} />
        <span class="clock" class:ot={overtime} title={overtime ? 'Verlängerung' : undefined}>{clock}</span>
      </div>
      <Fighter player={game.players[opp]} mood={moods[opp]} popups={popups[opp]} color={COLORS[1]} flip label={game.players[opp].name} />
      <div class="bursts" aria-hidden="true">
        {#each bursts as b (b.id)}<span class="burst" class:right={b.p !== me}></span>{/each}
      </div>
      <div class="shots" aria-hidden="true">
        {#each shots as s (s.id)}
          <span class="shot" class:rtl={s.from !== me}><Heart size={18} color={s.from === me ? COLORS[0] : COLORS[1]} /></span>
        {/each}
      </div>
    </header>

    <div class="pathbox">
      <PathTrack
        posMe={game.players[me].pos}
        posOpp={game.players[opp].pos}
        lapMe={game.players[me].lapProgress}
        lapOpp={game.players[opp].lapProgress}
        colorMe={COLORS[0]}
        colorOpp={COLORS[1]}
      />
      <div class="progress muted">
        {#if adventure}Stufe {room.stage} · Gegner greift im Takt an{:else}Gegner-Sudoku: {game.players[opp].filled}/81{/if}
        <button class="leave" onclick={onLeave}>{adventure ? 'Pause' : 'Verlassen'}</button>
      </div>
    </div>

    {#if landscape}
      <NumPad layout={short ? 'row' : 'grid'} {counts} {notesMode} hintsLeft={game.board.hintsLeft} {sound}
        onDigit={digit} onToggleNotes={() => (notesMode = !notesMode)} onErase={erase} onHint={hint} onToggleSound={toggleSound} />
    {/if}
  </div>

  <div class="boardwrap">
    <div class="boardsize">
      <Board {board} {given} {notes} {selected} {wrongCell} {wrongTick} {solvedFlash} onSelect={select} />
      <div class="toasts" aria-live="polite">
        {#each toasts as t (t.id)}<div class="toast" class:big={t.big}>{t.text}</div>{/each}
      </div>
      {#if room.phase === 'paused'}
        <div class="pause">
          <strong>Pause</strong>
          <span>{partnerGone ? `${game.players[opp].name} ist gerade nicht verbunden.` : 'Verbindung wird wiederhergestellt …'}</span>
          <span class="muted">Sobald ihr beide da seid, geht es genau hier weiter.</span>
        </div>
      {/if}
    </div>
  </div>

  {#if !landscape}
    <NumPad layout="row" {counts} {notesMode} hintsLeft={game.board.hintsLeft} {sound}
      onDigit={digit} onToggleNotes={() => (notesMode = !notesMode)} onErase={erase} onHint={hint} onToggleSound={toggleSound} />
  {/if}
</div>

{#if room.phase === 'finished' && game.winner !== null}
  <Finish
    {game}
    mode={room.mode}
    reward={room.reward}
    onRematch={() => (adventure ? onNext?.() : send({ t: 'rematch' }))}
    onLeave={() => (adventure ? onOverview?.() : onLeave())}
  />
{/if}

<style>
  .game { height: 100dvh; padding: 8px; gap: 8px; max-width: 1400px; margin: 0 auto; }
  .portrait { display: flex; flex-direction: column; max-width: 720px; }
  .landscape { display: grid; grid-template-columns: minmax(280px, 1fr) auto; grid-template-areas: 'side board'; }
  .landscape .side { grid-area: side; display: flex; flex-direction: column; gap: 8px; min-height: 0; overflow: auto; justify-content: space-between; }
  .landscape .boardwrap { grid-area: board; height: calc(100dvh - 16px); width: min(calc(100dvh - 16px), 62vw); }
  .portrait .side { display: contents; }
  .fighters { position: relative; display: flex; align-items: center; gap: 4px; background: white; border-radius: var(--radius); padding: 8px; box-shadow: var(--shadow); }
  .vs { display: flex; flex-direction: column; align-items: center; flex: none; }
  .clock.ot { color: var(--red); animation: beat 1s ease-in-out infinite; }
  @keyframes beat { 50% { transform: scale(1.15); } }
  .clock { font-size: 0.72rem; font-weight: 800; color: var(--ink-soft); font-variant-numeric: tabular-nums; }
  .bursts { position: absolute; inset: 0; pointer-events: none; }
  .burst { position: absolute; left: 6%; top: 50%; width: 80px; height: 80px; margin-top: -40px; border-radius: 50%; border: 6px solid #ffb84d; box-shadow: 0 0 18px #ffd27a; animation: burst 0.85s ease-out forwards; }
  .burst.right { left: auto; right: 6%; }
  @keyframes burst { from { transform: scale(0.3); opacity: 1; } to { transform: scale(1.8); opacity: 0; } }
  .shots { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .shot { position: absolute; top: 40%; left: 15%; animation: fly 0.45s ease-in forwards; }
  .shot.rtl { left: auto; right: 15%; animation-name: flyback; }
  @keyframes fly { to { left: 80%; transform: rotate(40deg) scale(1.4); } }
  @keyframes flyback { to { right: 80%; transform: rotate(-40deg) scale(1.4); } }
  .short.landscape .pathbox :global(svg) { max-height: 104px; }
  .short.landscape .fighters { padding: 4px 8px; }
  .pathbox { background: white; border-radius: var(--radius); padding: 6px 10px 4px; box-shadow: var(--shadow); }
  .progress { display: flex; justify-content: space-between; align-items: center; font-size: 0.75rem; font-weight: 700; }
  .leave { background: none; color: var(--ink-soft); font-size: 0.75rem; text-decoration: underline; padding: 6px; min-height: 32px; }
  .boardwrap { flex: 1; min-height: 0; container-type: size; display: flex; align-items: center; justify-content: center; }
  .boardsize { position: relative; width: min(100cqw, 100cqh); }
  .toasts { position: absolute; left: 0; right: 0; top: 8%; display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; z-index: 3; }
  .toast { background: rgba(74, 63, 85, 0.88); color: white; padding: 6px 14px; border-radius: 999px; font-weight: 800; font-size: 0.9rem; animation: tin 1.3s ease-out forwards; text-align: center; }
  .toast.big { background: var(--pink-deep); font-size: 1.1rem; padding: 10px 18px; animation-duration: 1.8s; }
  @keyframes tin { 0% { opacity: 0; transform: translateY(10px) scale(0.9); } 12% { opacity: 1; transform: none; } 80% { opacity: 1; } 100% { opacity: 0; transform: translateY(-10px); } }
  .pause { position: absolute; inset: 0; border-radius: 14px; background: rgba(255, 248, 242, 0.93); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 20px; z-index: 4; }
  .pause strong { font-size: 1.8rem; color: var(--lav); }
</style>
