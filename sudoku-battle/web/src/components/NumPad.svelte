<script lang="ts">
  let { counts, notesMode, hintsLeft, sound, layout, onDigit, onToggleNotes, onErase, onHint, onToggleSound }: {
    counts: number[];
    notesMode: boolean;
    hintsLeft: number;
    sound: boolean;
    layout: 'row' | 'grid';
    onDigit: (d: number) => void;
    onToggleNotes: () => void;
    onErase: () => void;
    onHint: () => void;
    onToggleSound: () => void;
  } = $props();
</script>

<div class="pad {layout}">
  <div class="digits">
    {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as d}
      <button class="digit" class:done={counts[d] >= 9} class:notes={notesMode} onpointerdown={(e) => { e.preventDefault(); onDigit(d); }} aria-label="Zahl {d}">
        <span class="n">{d}</span>
        <span class="left">{counts[d] >= 9 ? '✓' : 9 - counts[d]}</span>
      </button>
    {/each}
  </div>
  <div class="tools">
    <button class="tool" class:on={notesMode} onclick={onToggleNotes} aria-pressed={notesMode}>
      <svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16v4zM14 6l4 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" /></svg>
      Notizen {notesMode ? 'an' : 'aus'}
    </button>
    <button class="tool" onclick={onErase}>
      <svg viewBox="0 0 24 24"><path d="M7 21h10M5 15l8-8 6 6-6 6H9z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" /></svg>
      Löschen
    </button>
    <button class="tool" onclick={onHint} disabled={hintsLeft <= 0}>
      <svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" /></svg>
      Hinweis ({hintsLeft})
    </button>
    <button class="tool" onclick={onToggleSound} aria-pressed={sound}>
      <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />{#if sound}<path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" stroke="currentColor" stroke-width="2" fill="none" />{:else}<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" />{/if}</svg>
      Ton {sound ? 'an' : 'aus'}
    </button>
  </div>
</div>

<style>
  .pad { display: flex; flex-direction: column; gap: 8px; width: 100%; }
  .digits { display: grid; grid-template-columns: repeat(9, 1fr); gap: 5px; }
  .grid .digits { grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .digit {
    position: relative; background: white; border-radius: 14px; box-shadow: 0 3px 0 #eadbe4; min-height: 56px;
    display: flex; align-items: center; justify-content: center; color: var(--pink-deep);
  }
  .grid .digit { min-height: 62px; }
  .digit:active { transform: translateY(2px); box-shadow: 0 1px 0 #eadbe4; }
  .digit.notes { color: var(--lav); }
  .digit.done { opacity: 0.35; }
  .n { font-size: 1.7rem; font-weight: 800; }
  .left { position: absolute; right: 5px; bottom: 3px; font-size: 0.62rem; color: var(--ink-soft); font-weight: 700; }
  .tools { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .grid .tools { grid-template-columns: repeat(2, 1fr); }
  .tool {
    background: var(--lav-soft); border-radius: 12px; min-height: 48px; font-size: 0.75rem; font-weight: 800;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 4px;
  }
  .tool svg { width: 20px; height: 20px; }
  .tool.on { background: var(--lav); color: white; }
  .tool:disabled { opacity: 0.4; }
</style>
