<script lang="ts">
  import { conn, connect, disconnect, createRoom } from './lib/net.svelte';
  import { unlock } from './lib/sound';
  import Start from './components/Start.svelte';
  import Lobby from './components/Lobby.svelte';
  import Game from './components/Game.svelte';

  function codeFromUrl(): string | null {
    const m = location.pathname.match(/^\/r\/([A-Za-z0-9]{4})$/);
    return m ? m[1].toUpperCase() : null;
  }

  let creating = $state(false);
  let startError = $state<string | null>(null);

  const initial = codeFromUrl();
  if (initial) connect(initial);

  window.addEventListener('popstate', () => {
    const c = codeFromUrl();
    if (c) connect(c);
    else leave(false);
  });

  async function onCreate() {
    creating = true;
    startError = null;
    try {
      const code = await createRoom();
      history.pushState({}, '', `/r/${code}`);
      connect(code);
    } catch {
      startError = 'Ups, das hat nicht geklappt. Bist du online?';
    } finally {
      creating = false;
    }
  }

  function onJoin(code: string) {
    history.pushState({}, '', `/r/${code}`);
    connect(code);
  }

  function leave(push = true) {
    disconnect();
    conn.room = null;
    conn.code = null;
    conn.error = null;
    if (push) history.pushState({}, '', '/');
  }
</script>

<svelte:window onpointerdown={unlock} />

{#if !conn.code || conn.status === 'failed'}
  <Start {onCreate} {onJoin} busy={creating} error={startError ?? conn.error} />
{:else if !conn.room}
  <div class="center">
    <div class="loader"></div>
    <p class="muted">Verbinde mit Raum {conn.code} …</p>
    <button class="btn secondary" onclick={() => leave()}>Abbrechen</button>
  </div>
{:else if conn.room.phase === 'lobby'}
  <Lobby room={conn.room} onLeave={() => leave()} />
{:else}
  <Game room={conn.room} onLeave={() => leave()} />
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
