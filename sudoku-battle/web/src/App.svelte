<script lang="ts">
  import { conn, connect, disconnect, createRoom } from './lib/net.svelte';
  import { me, loadProfile } from './lib/profile.svelte';
  import { unlock } from './lib/sound';
  import Start from './components/Start.svelte';
  import Lobby from './components/Lobby.svelte';
  import Game from './components/Game.svelte';
  import Collection from './components/Collection.svelte';
  import Gacha from './components/Gacha.svelte';
  import Adventure from './components/Adventure.svelte';

  type Page = 'start' | 'sammlung' | 'automat' | 'abenteuer' | 'raum';

  function pageFromUrl(): Page {
    const p = location.pathname;
    if (/^\/r\/[A-Za-z0-9]{4}$/.test(p)) return 'raum';
    if (p === '/sammlung') return 'sammlung';
    if (p === '/automat') return 'automat';
    if (p === '/abenteuer') return 'abenteuer';
    return 'start';
  }
  function codeFromUrl(): string | null {
    const m = location.pathname.match(/^\/r\/([A-Za-z0-9]{4})$/);
    return m ? m[1].toUpperCase() : null;
  }

  let page = $state<Page>(pageFromUrl());
  let creating = $state(false);
  let startError = $state<string | null>(null);

  loadProfile();
  const initial = codeFromUrl();
  if (initial) connect(initial);

  window.addEventListener('popstate', () => {
    const next = pageFromUrl();
    if (page === 'raum' || page === 'abenteuer') closeConnection();
    page = next;
    const c = codeFromUrl();
    if (c) connect(c);
  });

  function go(next: Page, path: string) {
    if (page === 'raum' || page === 'abenteuer') closeConnection();
    history.pushState({}, '', path);
    page = next;
    scrollTo(0, 0);
  }

  async function onCreate() {
    creating = true;
    startError = null;
    try {
      const code = await createRoom();
      go('raum', `/r/${code}`);
      connect(code);
    } catch {
      startError = 'Ups, das hat nicht geklappt. Bist du online?';
    } finally {
      creating = false;
    }
  }

  function onJoin(code: string) {
    go('raum', `/r/${code}`);
    connect(code);
  }

  function closeConnection() {
    disconnect();
    conn.room = null;
    conn.code = null;
    conn.adventure = null;
    conn.error = null;
  }

  const home = () => go('start', '/');
</script>

<svelte:window onpointerdown={unlock} />

{#if page === 'raum'}
  {#if !conn.code || conn.status === 'failed'}
    <Start
      {onCreate} {onJoin} busy={creating} error={startError ?? conn.error}
      onNav={(p) => go(p, `/${p}`)}
    />
  {:else if !conn.room}
    <div class="center">
      <div class="loader"></div>
      <p class="muted">Verbinde mit Raum {conn.code} …</p>
      <button class="btn secondary" onclick={home}>Abbrechen</button>
    </div>
  {:else if conn.room.phase === 'lobby'}
    <Lobby room={conn.room} onLeave={home} />
  {:else}
    <Game room={conn.room} onLeave={home} />
  {/if}
{:else if page === 'sammlung'}
  <Collection onBack={home} />
{:else if page === 'automat'}
  <Gacha onBack={home} onCollection={() => go('sammlung', '/sammlung')} />
{:else if page === 'abenteuer'}
  <Adventure onBack={home} onCollection={() => go('sammlung', '/sammlung')} />
{:else}
  <Start {onCreate} {onJoin} busy={creating} error={startError ?? me.error} onNav={(p) => go(p, `/${p}`)} />
{/if}

{#if conn.room && conn.status === 'reconnecting'}
  <div class="banner">Verbindung weg – verbinde neu …</div>
{/if}

<style>
  .center { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; }
  .loader { width: 46px; height: 46px; border-radius: 50%; border: 6px solid var(--pink-soft); border-top-color: var(--pink); animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .banner {
    position: fixed; top: calc(env(safe-area-inset-top) + 8px); left: 50%; transform: translateX(-50%);
    background: var(--ink); color: white; padding: 8px 16px; border-radius: 999px; font-weight: 700; z-index: 50;
    pointer-events: none; font-size: 0.9rem;
  }
</style>
