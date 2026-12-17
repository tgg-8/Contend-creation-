/**
 * Die Monsterchen: Art, Seltenheit und Fähigkeit. Zahlen dazu stehen in balance.ts,
 * Level-Rechnungen in progress.ts. Die Engine bekommt nur fertige Werte.
 */
export type MonsterId = 'blubb' | 'glimmi' | 'wuschel' | 'pilzling' | 'schnapp' | 'kiesel' | 'nebi' | 'mondi' | 'drachi';
export type Rarity = 'haeufig' | 'fein' | 'selten' | 'episch' | 'legendaer';
export type AbilityId =
  | 'heilquelle'
  | 'funkenregen'
  | 'flauschschild'
  | 'sporen'
  | 'schnappbiss'
  | 'steinpanzer'
  | 'blitz'
  | 'mondbiss'
  | 'feueratem';

export interface MonsterDef {
  id: MonsterId;
  label: string;
  rarity: Rarity;
  ability: AbilityId;
}

export const MONSTERS: MonsterDef[] = [
  { id: 'blubb', label: 'Blubb', rarity: 'haeufig', ability: 'heilquelle' },
  { id: 'glimmi', label: 'Glimmi', rarity: 'haeufig', ability: 'funkenregen' },
  { id: 'wuschel', label: 'Wuschel', rarity: 'haeufig', ability: 'flauschschild' },
  { id: 'pilzling', label: 'Pilzling', rarity: 'fein', ability: 'sporen' },
  { id: 'schnapp', label: 'Schnapp', rarity: 'fein', ability: 'schnappbiss' },
  { id: 'kiesel', label: 'Kiesel', rarity: 'selten', ability: 'steinpanzer' },
  { id: 'nebi', label: 'Nebi', rarity: 'selten', ability: 'blitz' },
  { id: 'mondi', label: 'Mondi', rarity: 'episch', ability: 'mondbiss' },
  { id: 'drachi', label: 'Drachi', rarity: 'legendaer', ability: 'feueratem' },
];

/** Diese Monster hat jedes neue Profil schon. */
export const STARTERS: MonsterId[] = ['blubb', 'glimmi', 'wuschel'];

export const RARITY_ORDER: Rarity[] = ['haeufig', 'fein', 'selten', 'episch', 'legendaer'];

export const RARITY_LABEL: Record<Rarity, string> = {
  haeufig: 'Häufig',
  fein: 'Fein',
  selten: 'Selten',
  episch: 'Episch',
  legendaer: 'Legendär',
};

export const ABILITY_INFO: Record<AbilityId, { name: string; text: string }> = {
  heilquelle: { name: 'Heilquelle', text: 'heilt sich' },
  funkenregen: { name: 'Funkenregen', text: 'trifft und setzt den Gegner in Brand' },
  flauschschild: { name: 'Flauschschild', text: 'baut einen dicken Schild auf' },
  sporen: { name: 'Sporenwolke', text: 'trifft und schwächt den nächsten Angriff des Gegners' },
  schnappbiss: { name: 'Schnappbiss', text: 'kritischer Biss mit viel Schaden' },
  steinpanzer: { name: 'Steinpanzer', text: 'Schild, der Treffer teilweise zurückwirft' },
  blitz: { name: 'Blitzschlag', text: 'trifft und lähmt: der nächste Angriff des Gegners verpufft' },
  mondbiss: { name: 'Mondbiss', text: 'trifft und stiehlt das Leben' },
  feueratem: { name: 'Feueratem', text: 'riesiger Feuerstoß und Brand' },
};

export function monsterById(id: string): MonsterDef {
  return MONSTERS.find((m) => m.id === id) ?? MONSTERS[0];
}

export function isMonsterId(id: unknown): id is MonsterId {
  return typeof id === 'string' && MONSTERS.some((m) => m.id === id);
}
