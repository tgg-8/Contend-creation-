<script lang="ts">
  import Monster from './Monster.svelte';
  import { send } from '../lib/net.svelte';
  import { me as profile, renamePlayer } from '../lib/profile.svelte';
  import { ABILITY_INFO, MONSTERS, monsterById, type MonsterId } from '../../../shared/src/monsters';
  import { BALANCE, type PresetId } from '../../../shared/src/balance';
  import { DIFFICULTIES, type Difficulty } from '../../../shared/src/grid';
  import type { PlayerSettings } from '../../../shared/src/settings';
  import type { RoomView } from '../../../shared/src/protocol';
  import type { PlayerIndex } from '../../../shared/src/engine';

  let { room, onLeave }: { room: RoomView; onLeave: () => void } = $props();

  const me = $derived(room.me);
  const other = $derived((me === 0 ? 1 : 0) as PlayerIndex);
  const mySeat = $derived(room.seats[me]!);
  const partner = $derived(room.seats[other]);

  // Eigene Eingaben lokal halten, damit beim Tippen nichts überschrieben wird.
  let name = $state('');
  let monsterName = $state('');
  let monster = $state<MonsterId>('blubb');
  let initialized = false;
  const prof = $derived(profile.view?.profile);
  const owned = $derived(MONSTERS.filter((m) => prof?.monsters[m.id]));
  const nickOf = (m: MonsterId) => prof?.monsters[m]?.nickname ?? monsterById(m).label;
  $effect(() => {
    if (initialized || !mySeat) return;
    if (prof && profile.code) {
      // Mit Profil: Name, Monster und Spitzname von dort übernehmen und dem Raum melden.
      name = mySeat.name.startsWith('Spieler ') ? prof.name : mySeat.name;
      monster = prof.selected;
      monsterName = nickOf(monster);
      initialized = true;
      sendProfile(0);
    } else if (!profile.loading && profile.error) {
      name = mySeat.name;
      monsterName = mySeat.monsterName;
      monster = mySeat.monster;
      initialized = true;
    }
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  function sendProfile(delay = 350) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      send({ t: 'profile', name, monster, monsterName, profile: profile.code ?? undefined });
      if (prof && name.trim() && name.trim() !== prof.name) renamePlayer(name).catch(() => {});
    }, delay);
  }
  function pickMonster(m: MonsterId) {
    // Hat man den Namen nicht selbst geändert, Spitznamen des neuen Monsters übernehmen.
    if (!monsterName || monsterName === nickOf(monster)) monsterName = nickOf(m);
    monster = m;
    sendProfile(0);
  }

  const link = $derived(`${location.origin}/r/${room.code}`);
  let copied = $state(false);
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Sudoku Battle', text: 'Komm in meinen Sudoku-Battle-Raum!', url: link });
      else {
        await navigator.clipboard.writeText(link);
        copied = true;
        setTimeout(() => (copied = false), 1800);
      }
    } catch {
      /* abgebrochen */
    }
  }

  const DIFF_LABEL: Record<Difficulty, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer', experte: 'Experte' };
  const S = BALANCE.settings;
  let favored = $state<PlayerIndex>(1);
  $effect(() => {
    if (room.preset && room.preset.id !== 'ausgeglichen') favored = room.preset.favored;
  });

  function setPreset(id: PresetId) {
    send({ t: 'preset', preset: id, favored });
  }
  function setFavored(p: PlayerIndex) {
    favored = p;
    if (room.preset && room.preset.id !== 'ausgeglichen') send({ t: 'preset', preset: room.preset.id, favored: p });
  }
  function change(p: PlayerIndex, patch: Partial<PlayerSettings>) {
    send({ t: 'settings', player: p, settings: { ...room.settings[p], ...patch } });
  }
  const seatName = (p: PlayerIndex) => (p === me ? `${name || 'Du'} (du)` : (room.seats[p]?.name ?? 'Partner'));
</script>

<main>
  <header>
    <button class="back" onclick={onLeave} aria-label="Raum verlassen">‹</button>
    <div class="code">
      <span class="muted">Raum</span>
      <strong>{room.code}</strong>
    </div>
    <button class="btn secondary share" onclick={share}>{copied ? 'Kopiert!' : 'Link teilen'}</button>
  </header>

  {#if !partner}
    <div class="card waiting">
      <div class="dots"><span></span><span></span><span></span></div>
      <p>Warte auf deinen Schatz … Schick den Link oder den Code <strong>{room.code}</strong>.</p>
    </div>
  {/if}

  <section class="card">
    <h2>Dein Monster</h2>
    <div class="animals">
      {#each owned as m}
        <button class="animal-pick" class:active={monster === m.id} onclick={() => pickMonster(m.id)} aria-label={m.label}>
          <Monster monster={m.id} size={54} mood={monster === m.id ? 'happy' : 'idle'} />
          <span>{nickOf(m.id)}</span>
          <small>{ABILITY_INFO[m.ability].name}</small>
        </button>
      {/each}
    </div>
    <p class="muted small">Im Duell kämpfen beide Monster gleich stark – nur die Fähigkeit ist verschieden. Mehr Monster gibt es im Gacha-Automaten.</p>
    <div class="fields">
      <label>Dein Name
        <input maxlength="20" bind:value={name} oninput={() => sendProfile()} placeholder="Name" />
      </label>
      <label>Name des Monsters
        <input maxlength="20" bind:value={monsterName} oninput={() => sendProfile()} placeholder="Monstername" />
      </label>
    </div>
  </section>

  <section class="card">
    <h2>Fairness</h2>
    <p class="muted small">Wer besser in Sudoku ist, gibt dem anderen einen Vorteil. Beide sehen alles und bestätigen mit „Bereit“.</p>
    <div class="presets">
      {#each Object.entries(BALANCE.presets) as [id, p]}
        <button class="chip" class:active={room.preset?.id === id} onclick={() => setPreset(id as PresetId)}>{p.label}</button>
      {/each}
    </div>
    {#if room.preset?.id !== 'ausgeglichen'}
      <div class="favored">
        <span class="muted">Vorteil für:</span>
        {#each [0, 1] as const as p}
          <button class="chip small" class:active={favored === p} onclick={() => setFavored(p)} disabled={!room.seats[p]}>
            {seatName(p)}
          </button>
        {/each}
      </div>
    {/if}

    <div class="table">
      <div></div>
      {#each [0, 1] as const as p}<div class="th">{seatName(p)}</div>{/each}

      <div class="rh">Sudoku</div>
      {#each [0, 1] as const as p}
        <select value={room.settings[p].difficulty} onchange={(e) => change(p, { difficulty: e.currentTarget.value as Difficulty })}>
          {#each DIFFICULTIES as d}<option value={d}>{DIFF_LABEL[d]}</option>{/each}
        </select>
      {/each}

      <div class="rh">Lebenspunkte</div>
      {#each [0, 1] as const as p}
        <div class="stepper">
          <button onclick={() => change(p, { hp: room.settings[p].hp - S.hp.step })} disabled={room.settings[p].hp <= S.hp.min}>−</button>
          <span>{room.settings[p].hp}</span>
          <button onclick={() => change(p, { hp: room.settings[p].hp + S.hp.step })} disabled={room.settings[p].hp >= S.hp.max}>+</button>
        </div>
      {/each}

      <div class="rh">Angriff</div>
      {#each [0, 1] as const as p}
        <div class="stepper">
          <button onclick={() => change(p, { attack: room.settings[p].attack - S.attack.step })} disabled={room.settings[p].attack <= S.attack.min}>−</button>
          <span>{room.settings[p].attack} %</span>
          <button onclick={() => change(p, { attack: room.settings[p].attack + S.attack.step })} disabled={room.settings[p].attack >= S.attack.max}>+</button>
        </div>
      {/each}

      <div class="rh">Hinweise</div>
      {#each [0, 1] as const as p}
        <div class="stepper">
          <button onclick={() => change(p, { hints: room.settings[p].hints - 1 })} disabled={room.settings[p].hints <= S.hints.min}>−</button>
          <span>{room.settings[p].hints}</span>
          <button onclick={() => change(p, { hints: room.settings[p].hints + 1 })} disabled={room.settings[p].hints >= S.hints.max}>+</button>
        </div>
      {/each}
    </div>
    <p class="muted small">Hinweise gelten pro Sudoku. Tipp: Die stärkere Person spielt „Schwer“.</p>
  </section>

  <footer>
    <div class="status">
      {#each [0, 1] as const as p}
        <span class="pill" class:ok={room.seats[p]?.ready}>
          {room.seats[p] ? (room.seats[p]!.ready ? '✓ ' : '… ') + (p === me ? 'Du' : room.seats[p]!.name) : 'frei'}
        </span>
      {/each}
    </div>
    <button
      class="btn {mySeat.ready ? 'secondary' : 'mint'} ready"
      disabled={!partner}
      onclick={() => send({ t: 'ready', ready: !mySeat.ready })}
    >
      {mySeat.ready ? 'Doch nicht bereit' : 'Bereit!'}
    </button>
  </footer>
</main>

<style>
  main { max-width: 640px; overflow-x: hidden; margin: 0 auto; padding: 12px 12px 120px; display: flex; flex-direction: column; gap: 12px; }
  header { display: flex; align-items: center; gap: 10px; }
  .back { background: none; font-size: 2rem; width: 44px; height: 44px; color: var(--ink-soft); }
  .code { flex: 1; display: flex; flex-direction: column; line-height: 1.1; }
  .code strong { font-size: 1.8rem; letter-spacing: 0.15em; color: var(--pink-deep); }
  .share { font-size: 0.95rem; padding: 10px 16px; min-height: 44px; }
  h2 { font-size: 1.15rem; margin-bottom: 8px; }
  .small { font-size: 0.85rem; margin: 4px 0 10px; }
  .waiting { display: flex; align-items: center; gap: 12px; background: var(--pink-soft); }
  .waiting p { margin: 0; }
  .dots span { display: inline-block; width: 8px; height: 8px; margin: 0 2px; border-radius: 50%; background: var(--pink); animation: d 1s infinite; }
  .dots span:nth-child(2) { animation-delay: 0.15s; } .dots span:nth-child(3) { animation-delay: 0.3s; }
  @keyframes d { 50% { transform: translateY(-6px); } }
  .animals { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
  @media (max-width: 420px) { .animals { grid-template-columns: repeat(3, 1fr); } }
  .animal-pick { background: var(--cream); border-radius: 14px; padding: 6px 2px; display: flex; flex-direction: column; align-items: center; font-size: 0.8rem; border: 2px solid transparent; min-width: 0; }
  .animal-pick span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
  .animal-pick small { font-size: 0.65rem; color: var(--ink-soft); }
  .animal-pick.active { border-color: var(--pink); background: var(--pink-soft); }
  .fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
  label { display: flex; flex-direction: column; font-size: 0.85rem; color: var(--ink-soft); gap: 4px; min-width: 0; }
  input { border: 2px solid var(--line); border-radius: 12px; padding: 10px; font-size: 1rem; background: var(--cream); color: var(--ink); min-width: 0; width: 100%; }
  input:focus, select:focus { outline: none; border-color: var(--lav); }
  .presets, .favored { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .favored { margin-top: 10px; }
  .chip { background: var(--lav-soft); border-radius: 999px; padding: 10px 14px; font-weight: 700; min-height: 44px; border: 2px solid transparent; }
  .chip.small { min-height: 38px; padding: 6px 12px; font-size: 0.9rem; }
  .chip.active { background: var(--lav); color: white; }
  .chip:disabled { opacity: 0.4; }
  .table { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: center; margin-top: 14px; }
  .th { font-weight: 800; text-align: center; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rh { font-size: 0.9rem; color: var(--ink-soft); }
  select { border: 2px solid var(--line); border-radius: 12px; padding: 8px; background: var(--cream); min-height: 44px; width: 100%; }
  .stepper { display: flex; align-items: center; justify-content: space-between; background: var(--cream); border-radius: 12px; border: 2px solid var(--line); }
  .stepper button { width: 36px; flex: none; height: 40px; background: none; font-size: 1.3rem; font-weight: 800; color: var(--pink-deep); }
  .stepper button:disabled { opacity: 0.3; }
  .stepper span { font-weight: 800; white-space: nowrap; font-size: 0.95rem; }
  footer {
    position: fixed; left: 0; right: 0; bottom: 0; padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
    background: rgba(255, 248, 242, 0.95); backdrop-filter: blur(6px); display: flex; gap: 10px; align-items: center; justify-content: center;
    border-top: 1px solid var(--line);
  }
  .status { display: flex; gap: 6px; }
  .pill { background: var(--line); border-radius: 999px; padding: 6px 10px; font-size: 0.85rem; font-weight: 700; white-space: nowrap; }
  .pill.ok { background: var(--mint-soft); color: #2d8a62; }
  .ready { min-width: 180px; }
</style>
