<script lang="ts">
  let { board, given, notes, selected, wrongCell, wrongTick, solvedFlash, onSelect }: {
    board: number[];
    given: boolean[];
    notes: number[][];
    selected: number | null;
    wrongCell: number | null;
    wrongTick: number;
    solvedFlash: number;
    onSelect: (cell: number) => void;
  } = $props();

  const selVal = $derived(selected !== null ? board[selected] : 0);
  function related(i: number): boolean {
    if (selected === null) return false;
    const r = Math.floor(i / 9), c = i % 9, sr = Math.floor(selected / 9), sc = selected % 9;
    return r === sr || c === sc || (Math.floor(r / 3) === Math.floor(sr / 3) && Math.floor(c / 3) === Math.floor(sc / 3));
  }
</script>

<div class="board" role="grid" aria-label="Sudoku">
  {#key solvedFlash}<div class="flash" class:on={solvedFlash > 0}></div>{/key}
  {#each board as v, i}
    {@const r = Math.floor(i / 9)}
    {@const c = i % 9}
    <button
      class="cell"
      class:given={given[i]}
      class:sel={selected === i}
      class:rel={related(i)}
      class:same={selVal !== 0 && v === selVal}
      class:bt={r % 3 === 0}
      class:bl={c % 3 === 0}
      class:br={c === 8}
      class:bb={r === 8}
      data-cell={i}
      aria-label="Zeile {r + 1}, Spalte {c + 1}{v ? `: ${v}` : ''}"
      onpointerdown={(e) => { e.preventDefault(); onSelect(i); }}
    >
      {#if v}
        <span class="val">{v}</span>
      {:else if notes[i]?.length}
        <span class="notes">
          {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as n}<span class:hl={n === selVal}>{notes[i].includes(n) ? n : ''}</span>{/each}
        </span>
      {/if}
      {#if wrongCell === i}
        {#key wrongTick}<span class="wrong"></span>{/key}
      {/if}
    </button>
  {/each}
</div>

<style>
  .board {
    position: relative; display: grid; grid-template-columns: repeat(9, 1fr); width: 100%; aspect-ratio: 1;
    background: white; border-radius: 14px; overflow: hidden; box-shadow: var(--shadow); border: 3px solid var(--ink);
  }
  .cell {
    position: relative; background: white; padding: 0; border: 0;
    border-right: 1px solid var(--line); border-bottom: 1px solid var(--line);
    display: flex; align-items: center; justify-content: center; font-size: clamp(1rem, 5.2cqi, 2.4rem);
    container-type: size;
  }
  .cell.bt { border-top: 2px solid var(--ink); }
  .cell.bl { border-left: 2px solid var(--ink); }
  .cell.br { border-right: 0; }
  .cell.bb { border-bottom: 0; }
  .board > .cell:nth-child(-n + 10) { border-top: 0; }
  .cell:nth-child(9n + 2) { border-left: 0; }
  .cell.rel { background: #fdf3f7; }
  .cell.same { background: var(--lav-soft); }
  .cell.sel { background: var(--pink-soft); box-shadow: inset 0 0 0 3px var(--pink); }
  .val { font-size: 62cqh; font-weight: 700; color: var(--pink-deep); line-height: 1; }
  .given .val { color: var(--ink); font-weight: 800; }
  .notes { position: absolute; inset: 6%; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); }
  .notes span { font-size: 27cqh; line-height: 1; display: flex; align-items: center; justify-content: center; color: var(--ink-soft); font-weight: 700; }
  .notes span.hl { color: var(--lav); font-weight: 900; }
  .wrong { position: absolute; inset: 0; background: rgba(255, 107, 107, 0.55); animation: wrong 0.6s ease-out forwards; pointer-events: none; }
  @keyframes wrong { 0% { opacity: 1; } 100% { opacity: 0; } }
  .flash { position: absolute; inset: 0; pointer-events: none; z-index: 2; opacity: 0; }
  .flash.on { animation: solved 1.2s ease-out; background: radial-gradient(circle, rgba(255, 209, 102, 0.8), rgba(255, 143, 171, 0.3)); }
  @keyframes solved { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
</style>
