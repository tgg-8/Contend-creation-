/**
 * Tierwerte – getrennt von der Spiellogik.
 * Im späteren Advancing-Modus kommen hier Level und Upgrades dazu
 * (z. B. `statsFor(animal, level, upgrades)`); die Engine liest nur `AnimalStats`.
 */
export type AnimalId = 'katze' | 'hase' | 'fuchs' | 'igel' | 'pinguin' | 'panda';

export interface AnimalStats {
  /** Zuschlag auf Lebenspunkte in Prozent. */
  hpBonus: number;
  /** Zuschlag auf Angriffsstärke in Prozent. */
  attackBonus: number;
}

export interface AnimalDef {
  id: AnimalId;
  label: string;
  defaultName: string;
  stats: AnimalStats;
}

export const ANIMALS: AnimalDef[] = [
  { id: 'katze', label: 'Katze', defaultName: 'Mochi', stats: { hpBonus: 0, attackBonus: 0 } },
  { id: 'hase', label: 'Hase', defaultName: 'Hoppel', stats: { hpBonus: 0, attackBonus: 0 } },
  { id: 'fuchs', label: 'Fuchs', defaultName: 'Flocke', stats: { hpBonus: 0, attackBonus: 0 } },
  { id: 'igel', label: 'Igel', defaultName: 'Pieks', stats: { hpBonus: 0, attackBonus: 0 } },
  { id: 'pinguin', label: 'Pinguin', defaultName: 'Frosti', stats: { hpBonus: 0, attackBonus: 0 } },
  { id: 'panda', label: 'Panda', defaultName: 'Bambus', stats: { hpBonus: 0, attackBonus: 0 } },
];

export function animalById(id: string): AnimalDef {
  return ANIMALS.find((a) => a.id === id) ?? ANIMALS[0];
}

export function isAnimalId(id: unknown): id is AnimalId {
  return typeof id === 'string' && ANIMALS.some((a) => a.id === id);
}

/** Heute: feste Werte. Später: hier Level/Upgrades einrechnen. */
export function statsFor(id: AnimalId): AnimalStats {
  return animalById(id).stats;
}
