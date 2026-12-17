<script lang="ts">
  import Animal from './Animal.svelte';
  import Heart from './Heart.svelte';
  import { ROOM_CODE_ALPHABET, isRoomCode } from '../../../shared/src/protocol';

  let { onCreate, onJoin, busy, error }: {
    onCreate: () => void;
    onJoin: (code: string) => void;
    busy: boolean;
    error: string | null;
  } = $props();

  let code = $state('');
  const clean = (s: string) => [...s.toUpperCase()].filter((c) => ROOM_CODE_ALPHABET.includes(c)).join('').slice(0, 4);
</script>

<main>
  <div class="hero">
    <Animal animal="katze" size={96} />
    <div class="heart"><Heart size={40} /></div>
    <Animal animal="hase" size={96} flip />
  </div>
  <h1>Sudoku Battle</h1>
  <p class="muted sub">Löst eure Sudokus – und lasst eure Tiere kämpfen.</p>

  <div class="card actions">
    <button class="btn" onclick={onCreate} disabled={busy}>{busy ? 'Einen Moment …' : 'Raum erstellen'}</button>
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
</main>

<style>
  main { min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; gap: 10px; text-align: center; }
  .hero { display: flex; align-items: center; gap: 4px; }
  .heart { font-size: 2.2rem; color: var(--pink); animation: beat 1.2s ease-in-out infinite; }
  @keyframes beat { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.25); } }
  h1 { font-size: 2.3rem; letter-spacing: 0.02em; color: var(--pink-deep); }
  .sub { margin: 0 0 12px; }
  .actions { display: flex; flex-direction: column; gap: 12px; width: min(380px, 100%); }
  .or { font-size: 0.9rem; }
  form { display: flex; gap: 8px; }
  input {
    flex: 1; min-width: 0; font-size: 1.5rem; font-weight: 800; letter-spacing: 0.3em; text-align: center;
    border: 2px solid var(--line); border-radius: 14px; padding: 8px; background: var(--cream); text-transform: uppercase;
  }
  input:focus { outline: none; border-color: var(--lav); }
  .error { color: var(--red); font-weight: 700; margin: 0; }
</style>
