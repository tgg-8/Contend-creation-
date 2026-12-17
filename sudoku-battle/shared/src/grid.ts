/** Raster-Grundlagen ohne Rätsel-Vorrat (darf ins Gerät). */

/** 81 Zahlen, 0 = leer. Index = Zeile * 9 + Spalte. */
export type Grid = number[];
export type Difficulty = 'leicht' | 'mittel' | 'schwer' | 'experte';
export const DIFFICULTIES: Difficulty[] = ['leicht', 'mittel', 'schwer', 'experte'];

export const PEERS: number[][] = (() => {
  const peers: number[][] = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9;
    const br = r - (r % 3), bc = c - (c % 3);
    const s = new Set<number>();
    for (let k = 0; k < 9; k++) {
      s.add(r * 9 + k);
      s.add(k * 9 + c);
      s.add((br + Math.floor(k / 3)) * 9 + bc + (k % 3));
    }
    s.delete(i);
    peers.push([...s]);
  }
  return peers;
})();

export function peersOf(cell: number): number[] {
  return PEERS[cell];
}
