<script lang="ts">
  /** Rundkurs als "Stadion"-Form mit 30 Feldern und zwei Spielfiguren. */
  import { BALANCE } from '../../../shared/src/balance';
  import { TILE_INFO } from '../lib/tiles';

  let { posMe, posOpp, lapMe, lapOpp, colorMe, colorOpp }: {
    posMe: number; posOpp: number; lapMe: number; lapOpp: number; colorMe: string; colorOpp: string;
  } = $props();

  const tiles = BALANCE.path.tiles;
  const L = tiles.length;
  const W = 320, H = 104, R = 40, X0 = 52, X1 = W - 52, CY = H / 2;
  const S = X1 - X0;
  const P = 2 * S + 2 * Math.PI * R;

  /** Punkt auf der Bahn, Start oben links, im Uhrzeigersinn. */
  function at(i: number): { x: number; y: number } {
    let d = ((i % L) + L) % L * (P / L);
    if (d < S) return { x: X0 + d, y: CY - R };
    d -= S;
    if (d < Math.PI * R) { const a = -Math.PI / 2 + d / R; return { x: X1 + R * Math.cos(a), y: CY + R * Math.sin(a) }; }
    d -= Math.PI * R;
    if (d < S) return { x: X1 - d, y: CY + R };
    d -= S;
    const a = Math.PI / 2 + d / R;
    return { x: X0 + R * Math.cos(a), y: CY + R * Math.sin(a) };
  }
  const pts = tiles.map((_, i) => at(i));

  // Figuren hüpfen Feld für Feld zum Ziel.
  let shownMe = $state(0);
  let shownOpp = $state(0);
  function follow(get: () => number, getShown: () => number, set: (v: number) => void) {
    $effect(() => {
      const target = get();
      const id = setInterval(() => {
        const cur = getShown();
        if (cur === target) return clearInterval(id);
        const fwd = (target - cur + L) % L;
        set(fwd <= L / 2 ? (cur + 1) % L : (cur - 1 + L) % L);
      }, 90);
      return () => clearInterval(id);
    });
  }
  follow(() => posMe, () => shownMe, (v) => (shownMe = v));
  follow(() => posOpp, () => shownOpp, (v) => (shownOpp = v));
  const me = $derived(pts[shownMe]);
  const opp = $derived(pts[shownOpp]);
</script>

<div class="track">
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Spielpfad">
    <rect x={X0 - R} y={CY - R} width={S + 2 * R} height={2 * R} rx={R} fill="none" stroke="#efe3ea" stroke-width="16" />
    {#each pts as p, i}
      <g>
        <circle cx={p.x} cy={p.y} r="9.5" fill={TILE_INFO[tiles[i]].color} stroke="white" stroke-width="1.5" />
        {#if TILE_INFO[tiles[i]].icon}
          <path d={TILE_INFO[tiles[i]].icon} transform="translate({p.x} {p.y}) scale(1.1)" fill="white" />
        {:else}
          <text x={p.x} y={p.y + 3.6} text-anchor="middle" font-size={tiles[i] === 'doppelt' ? 8 : 11} font-weight="900" fill="white">{TILE_INFO[tiles[i]].text}</text>
        {/if}
      </g>
    {/each}
    <g class="token" style="transform: translate({opp.x + 5}px, {opp.y + 5}px)">
      <circle r="7" fill={colorOpp} stroke="white" stroke-width="2.5" />
    </g>
    <g class="token" style="transform: translate({me.x - 5}px, {me.y - 5}px)">
      <circle r="7" fill={colorMe} stroke="white" stroke-width="2.5" />
    </g>
    <text x={W / 2} y={CY - 4} text-anchor="middle" font-size="10" fill="#8a7f96" font-weight="700">Runde</text>
    <text x={W / 2 - 34} y={CY + 12} text-anchor="middle" font-size="12" font-weight="800" fill={colorMe}>{Math.max(0, lapMe)}/{L}</text>
    <text x={W / 2} y={CY + 12} text-anchor="middle" font-size="12" fill="#8a7f96">·</text>
    <text x={W / 2 + 34} y={CY + 12} text-anchor="middle" font-size="12" font-weight="800" fill={colorOpp}>{Math.max(0, lapOpp)}/{L}</text>
  </svg>
</div>

<style>
  .track { width: 100%; }
  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .token { transition: transform 0.08s linear; }
  text { user-select: none; pointer-events: none; }
</style>
