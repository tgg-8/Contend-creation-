<script lang="ts">
  import Monster from './Monster.svelte';
  import CoinBadge from './CoinBadge.svelte';
  import { me, refreshProfile, renameMonster, renamePlayer, restoreProfile, selectMonster } from '../lib/profile.svelte';
  import { RARITY_COLOR } from '../lib/rarity';
  import { ABILITY_INFO, MONSTERS, RARITY_LABEL, monsterById, type MonsterId } from '../../../shared/src/monsters';
  import { abilitySpec, milestoneText, statBonus, xpToNext } from '../../../shared/src/progress';
  import { BALANCE } from '../../../shared/src/balance';
  import { formatProfileCode } from '../../../shared/src/protocol';

  let { onBack }: { onBack: () => void } = $props();

  refreshProfile();
  const p = $derived(me.view?.profile);
  let open = $state<MonsterId | null>(null);
  let nick = $state('');
  let playerName = $state('');
  let msg = $state<string | null>(null);
  let restoreInput = $state('');
  let showCode = $state(false);

  $effect(() => {
    if (p && !playerName) playerName = p.name;
  });

  function show(id: MonsterId) {
    if (!p?.monsters[id]) return;
    open = id;
    nick = p.monsters[id]!.nickname;
    msg = null;
  }
  async function act(fn: () => Promise<unknown>, ok?: string) {
    try {
      await fn();
      msg = ok ?? null;
    } catch (e) {
      msg = (e as Error).message;
    }
  }
  const owned = $derived(open && p ? p.monsters[open] : null);
  const spec = $derived(open && owned ? abilitySpec(open, owned.level) : null);
  const bonus = $derived(open && owned ? statBonus(open, owned.level) : null);
  const need = $derived(owned ? xpToNext(owned.level) : 1);
  const count = $derived(p ? Object.keys(p.monsters).length : 0);
</script>

<main>
  <header>
    <button class="back" onclick={onBack} aria-label="Zurück">‹</button>
    <h1>Meine Monster <span class="muted">{count}/{MONSTERS.length}</span></h1>
    <CoinBadge coins={p?.coins} />
  </header>

  <div class="grid">
    {#each MONSTERS as m}
      {@const o = p?.monsters[m.id]}
      {@const c = RARITY_COLOR[m.rarity]}
      <button class="mcard" class:locked={!o} class:sel={p?.selected === m.id} style="--f: {c.frame}; --g: {c.glow}" onclick={() => show(m.id)} disabled={!o}>
        <div class="stage"><Monster monster={m.id} size={70} locked={!o} /></div>
        <strong>{o ? o.nickname : '???'}</strong>
        <span class="lv">{o ? `Lv. ${o.level}` : RARITY_LABEL[m.rarity]}</span>
        {#if p?.selected === m.id}<em class="pick">dabei</em>{/if}
      </button>
    {/each}
  </div>
  <p class="muted small center">Neue Monster gibt es im Gacha-Automaten. Coins bekommt ihr für jeden Kampf.</p>

  <section class="card">
    <h2>Dein Name</h2>
    <form class="row" onsubmit={(e) => { e.preventDefault(); act(() => renamePlayer(playerName), 'Gespeichert.'); }}>
      <input maxlength="20" bind:value={playerName} aria-label="Dein Name" />
      <button class="btn secondary small">Speichern</button>
    </form>
  </section>

  <section class="card">
    <h2>Wiederherstellungscode</h2>
    <p class="muted small">Mit diesem Code holst du deine Monster auf ein neues Gerät. Gut aufheben, nicht weitergeben.</p>
    {#if showCode}
      <code class="code">{me.code ? formatProfileCode(me.code) : '…'}</code>
    {:else}
      <button class="btn secondary small" onclick={() => (showCode = true)}>Code anzeigen</button>
    {/if}
    <form class="row" onsubmit={(e) => { e.preventDefault(); act(() => restoreProfile(restoreInput), 'Profil geladen!'); }}>
      <input placeholder="XXXX-XXXX-XXXX-XXXX" bind:value={restoreInput} aria-label="Code eingeben" autocapitalize="characters" spellcheck="false" />
      <button class="btn secondary small">Laden</button>
    </form>
    {#if msg && !open}<p class="note">{msg}</p>{/if}
  </section>
</main>

{#if open && owned && spec && bonus}
  {@const def = monsterById(open)}
  {@const c = RARITY_COLOR[def.rarity]}
  <div class="overlay" role="presentation" onclick={(e) => e.target === e.currentTarget && (open = null)}>
    <div class="detail card" style="--f: {c.frame}; --g: {c.glow}; --b: {c.badge}">
      <button class="close" onclick={() => (open = null)} aria-label="Schließen">×</button>
      <div class="big"><Monster monster={open} size={140} mood="happy" /></div>
      <div class="title">
        <h2>{owned.nickname}</h2>
        <span class="badge">{RARITY_LABEL[def.rarity]}</span>
        {#if owned.nickname !== def.label}<span class="muted small">{def.label}</span>{/if}
      </div>
      <div class="level">
        <span class="lvnum">Lv. {owned.level}</span>
        <div class="xp" role="meter" aria-label="Erfahrung" aria-valuenow={owned.xp} aria-valuemax={need}>
          <div style="width: {need === Infinity ? 100 : (owned.xp / need) * 100}%"></div>
          <span>{need === Infinity ? 'Max' : `${owned.xp} / ${need} EP`}</span>
        </div>
      </div>
      <div class="stats">
        <div><b>+{bonus.hp} %</b><span>Leben</span></div>
        <div><b>+{bonus.attack} %</b><span>Angriff</span></div>
        <div><b>{Math.round(spec.power * 100)} %</b><span>Fähigkeit</span></div>
      </div>
      <div class="ability">
        <strong>{ABILITY_INFO[def.ability].name}</strong>
        <span>{ABILITY_INFO[def.ability].text} – alle {spec.every} richtigen Zahlen.</span>
      </div>
      <ul class="miles">
        {#each BALANCE.progression.milestones as m}
          <li class:done={owned.level >= m.level}><span class="mlv">{m.level}</span>{milestoneText(m)}<span class="mark">{owned.level >= m.level ? '✓' : ''}</span></li>
        {/each}
      </ul>
      <p class="muted small">Im Abenteuer zählen Level und Seltenheit voll. Im Duell kämpfen beide Monster gleich stark – nur die Fähigkeit macht den Unterschied.</p>
      <form class="row" onsubmit={(e) => { e.preventDefault(); act(() => renameMonster(open!, nick), 'Name gespeichert.'); }}>
        <input maxlength="20" bind:value={nick} aria-label="Name des Monsters" />
        <button class="btn secondary small">Umbenennen</button>
      </form>
      {#if p?.selected === open}
        <p class="chosen">Dieses Monster ist dabei.</p>
      {:else}
        <button class="btn mint" onclick={() => act(() => selectMonster(open!), 'Ausgewählt!')}>Auswählen</button>
      {/if}
      {#if msg}<p class="note">{msg}</p>{/if}
    </div>
  </div>
{/if}

<style>
  main { max-width: 640px; margin: 0 auto; padding: 12px 12px 40px; display: flex; flex-direction: column; gap: 12px; }
  header { display: flex; align-items: center; gap: 10px; }
  header h1 { flex: 1; font-size: 1.4rem; }
  header h1 span { font-size: 1rem; }
  .back { background: none; font-size: 2rem; width: 44px; height: 44px; color: var(--ink-soft); }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  @media (min-width: 560px) { .grid { grid-template-columns: repeat(5, 1fr); } }
  .mcard { position: relative; background: var(--f); border: 3px solid #2a1c2a; border-radius: 18px; padding: 6px 6px 8px; color: white; display: flex; flex-direction: column; align-items: center; gap: 2px; box-shadow: 0 4px 0 #2a1c2a; }
  .mcard.sel { outline: 4px solid var(--pink); outline-offset: 2px; }
  .mcard.locked { background: #b9b1bd; opacity: 0.8; }
  .stage { background: linear-gradient(#fff2df, var(--g, #f7d9b0)); border-radius: 12px; border: 2px solid #2a1c2a; width: 100%; display: flex; justify-content: center; padding: 4px 0; }
  .mcard strong { font-size: 0.9rem; text-shadow: 0 1px 0 #2a1c2a; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lv { font-size: 0.75rem; font-weight: 800; background: rgba(0, 0, 0, 0.25); border-radius: 999px; padding: 0 8px; }
  .pick { position: absolute; top: -8px; right: -6px; background: var(--pink-deep); color: white; font-style: normal; font-size: 0.7rem; font-weight: 800; padding: 2px 7px; border-radius: 999px; }
  .small { font-size: 0.85rem; margin: 4px 0 8px; }
  .center { text-align: center; }
  h2 { font-size: 1.1rem; margin-bottom: 6px; }
  .row { display: flex; gap: 8px; margin-top: 8px; }
  .row input { flex: 1; min-width: 0; border: 2px solid var(--line); border-radius: 12px; padding: 10px; font-size: 1rem; background: var(--cream); }
  .btn.small { font-size: 0.95rem; padding: 8px 14px; min-height: 44px; }
  .code { display: block; font-size: 1.25rem; font-weight: 800; letter-spacing: 0.08em; background: var(--lav-soft); border-radius: 12px; padding: 10px; text-align: center; user-select: all; }
  .note { margin: 8px 0 0; font-weight: 700; color: var(--lav); }
  .overlay { position: fixed; inset: 0; background: rgba(58, 35, 32, 0.45); display: flex; align-items: center; justify-content: center; padding: 14px; z-index: 30; overflow: auto; }
  .detail { position: relative; width: min(440px, 100%); max-height: calc(100dvh - 28px); overflow: auto; display: flex; flex-direction: column; gap: 10px; border: 4px solid var(--f); }
  .close { position: absolute; top: 6px; right: 8px; background: none; font-size: 2rem; width: 44px; height: 44px; color: var(--ink-soft); }
  .big { background: radial-gradient(circle, var(--g) 0, #fff8f2 70%); border-radius: 16px; display: flex; justify-content: center; padding: 8px; }
  .title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .badge { background: var(--b); color: white; font-weight: 800; font-size: 0.8rem; padding: 2px 10px; border-radius: 999px; }
  .level { display: flex; align-items: center; gap: 10px; }
  .lvnum { font-weight: 900; font-size: 1.2rem; color: var(--pink-deep); white-space: nowrap; }
  .xp { position: relative; flex: 1; height: 20px; background: #f1e8ee; border-radius: 999px; overflow: hidden; }
  .xp div { position: absolute; inset: 0 auto 0 0; background: var(--mint); border-radius: 999px; }
  .xp span { position: relative; display: block; text-align: center; font-size: 0.75rem; font-weight: 800; line-height: 20px; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; }
  .stats div { background: var(--cream); border-radius: 12px; padding: 6px; display: flex; flex-direction: column; }
  .stats b { font-size: 1.05rem; }
  .stats span { font-size: 0.75rem; color: var(--ink-soft); }
  .ability { background: var(--lav-soft); border-radius: 12px; padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; font-size: 0.9rem; }
  .miles { list-style: none; margin: 0; padding: 0; border-radius: 12px; overflow: hidden; border: 2px solid var(--line); }
  .miles li { display: flex; align-items: center; gap: 10px; padding: 6px 10px; font-size: 0.88rem; color: var(--ink-soft); background: #fbf6f8; }
  .miles li:nth-child(odd) { background: #f6eef2; }
  .miles li.done { color: var(--ink); font-weight: 800; }
  .mlv { width: 30px; height: 30px; flex: none; border-radius: 50%; background: #ffc94d; color: #6b4300; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 0.8rem; }
  .miles li:not(.done) .mlv { background: #eadfe5; color: #9a8f9f; }
  .mark { margin-left: auto; color: #2fb57d; font-weight: 900; }
  .chosen { text-align: center; font-weight: 800; color: #2fb57d; margin: 0; }
</style>
