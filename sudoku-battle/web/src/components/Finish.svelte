<script lang="ts">
  import Animal from './Animal.svelte';
  import Heart from './Heart.svelte';
  import type { GameView } from '../../../shared/src/view';

  let { game, onRematch, onLeave }: { game: GameView; onRematch: () => void; onLeave: () => void } = $props();
  const w = $derived(game.players[game.winner!]);
  const iWon = $derived(game.winner === game.me);
  const minutes = $derived(Math.floor(game.time / 60000));
  const seconds = $derived(Math.floor((game.time % 60000) / 1000).toString().padStart(2, '0'));
  const rows: [string, (s: GameView['players'][0]['stats']) => number][] = [
    ['Richtige Zahlen', (s) => s.correct],
    ['Fehler', (s) => s.wrong],
    ['Schaden gemacht', (s) => s.damageDealt],
    ['Geheilt', (s) => s.healed],
    ['Runden', (s) => s.laps],
    ['Sudokus gelöst', (s) => s.solved],
    ['Hinweise genutzt', (s) => s.hintsUsed],
  ];
  const confetti = Array.from({ length: 22 }, (_, i) => ({ left: (i * 37) % 100, delay: (i % 7) * 0.35, dur: 2.6 + (i % 5) * 0.4, size: 14 + (i % 4) * 6, color: ['#ff8fab', '#a993ff', '#6fd6aa', '#ffc94d'][i % 4] }));
</script>

<div class="overlay">
  <div class="confetti" aria-hidden="true">
    {#each confetti as c}
      <span style="left: {c.left}%; animation-delay: {c.delay}s; animation-duration: {c.dur}s"><Heart size={c.size} color={c.color} /></span>
    {/each}
  </div>
  <div class="card box">
    <div class="winner"><Animal animal={w.animal} mood="happy" size={120} /></div>
    <h1>{iWon ? 'Du hast gewonnen!' : `${w.name} hat gewonnen!`}</h1>
    <p class="muted">{w.animalName} ist der Champion · Spielzeit {minutes}:{seconds}</p>
    <table>
      <thead><tr><th></th><th>{game.players[game.me].name}</th><th>{game.players[game.me === 0 ? 1 : 0].name}</th></tr></thead>
      <tbody>
        {#each rows as [label, get]}
          <tr><td>{label}</td><td>{get(game.players[game.me].stats)}</td><td>{get(game.players[game.me === 0 ? 1 : 0].stats)}</td></tr>
        {/each}
      </tbody>
    </table>
    <div class="actions">
      <button class="btn" onclick={onRematch}>Revanche!</button>
      <button class="btn secondary" onclick={onLeave}>Startseite</button>
    </div>
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; background: rgba(255, 248, 242, 0.92); display: flex; align-items: center; justify-content: center; z-index: 40; padding: 16px; overflow: auto; }
  .box { width: min(440px, 100%); text-align: center; display: flex; flex-direction: column; gap: 8px; align-items: center; position: relative; }
  .winner { animation: hop 1s ease-in-out infinite; }
  @keyframes hop { 50% { transform: translateY(-12px); } }
  h1 { color: var(--pink-deep); font-size: 1.7rem; }
  p { margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: 0.95rem; }
  th { font-size: 0.85rem; padding: 4px; }
  td { padding: 5px 4px; border-top: 1px solid var(--line); }
  td:first-child { text-align: left; color: var(--ink-soft); }
  td:not(:first-child) { font-weight: 800; }
  .actions { display: flex; gap: 10px; width: 100%; }
  .actions .btn { flex: 1; }
  .confetti { position: fixed; inset: 0; pointer-events: none; overflow: hidden; }
  .confetti span { position: absolute; top: -40px; animation: fall linear infinite; }
  @keyframes fall { to { transform: translateY(110vh) rotate(360deg); } }
</style>
