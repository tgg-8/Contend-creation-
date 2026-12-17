/**
 * Fortschritt: Profil, Erfahrung, Level, Werte, Fähigkeitsstärke, Gacha und Gegner im Abenteuer.
 * Rein und deterministisch (Zufall nur über übergebene rng) – läuft auf dem Server, in Tests und in der Simulation.
 */
import { BALANCE } from './balance';
import { DIFFICULTIES, type Difficulty } from './grid';
import { MONSTERS, STARTERS, monsterById, isMonsterId, type MonsterId, type Rarity } from './monsters';
import type { AbilitySpec, PlayerSetup } from './engine';
import { defaultSettings } from './settings';
import { createRng, type Rng } from './rng';

export interface OwnedMonster {
  level: number;
  /** EP im aktuellen Level. */
  xp: number;
  nickname: string;
}

export interface Profile {
  v: 1;
  name: string;
  coins: number;
  monsters: Partial<Record<MonsterId, OwnedMonster>>;
  selected: MonsterId;
  adventure: {
    /** Nächste Stufe. */
    stage: number;
    best: number;
    /** Anpassung des Gegner-Takts (höher = flinker). */
    adapt: number;
    difficulty: Difficulty;
    /** Gemessene ms pro richtiger Zahl je Schwierigkeit. */
    pace: Partial<Record<Difficulty, number>>;
    /** Bestimmt den nächsten Gegner (bleibt bis zum Kampf gleich). */
    enemySeed: number;
  };
  stats: { duelsWon: number; duelsLost: number; advWon: number; advLost: number; pulls: number };
}

export interface Reward {
  coins: number;
  xp: number;
  monster: MonsterId;
  levelBefore: number;
  levelAfter: number;
}

export interface PullResult {
  monster: MonsterId;
  isNew: boolean;
  /** Bei Doppelten: EP für dieses Monster. */
  xp: number;
  levelBefore: number;
  levelAfter: number;
}

export interface Enemy {
  monster: MonsterId;
  name: string;
  level: number;
  hue: number;
  boss: boolean;
  stage: number;
}

const P = BALANCE.progression;

export function newProfile(seed: number): Profile {
  const monsters: Profile['monsters'] = {};
  for (const id of STARTERS) monsters[id] = { level: 1, xp: 0, nickname: monsterById(id).label };
  return {
    v: 1,
    name: 'Spieler',
    coins: 0,
    monsters,
    selected: STARTERS[0],
    adventure: { stage: 1, best: 0, adapt: BALANCE.adventure.adapt.start, difficulty: 'mittel', pace: {}, enemySeed: seed >>> 0 },
    stats: { duelsWon: 0, duelsLost: 0, advWon: 0, advLost: 0, pulls: 0 },
  };
}

/** EP von `level` auf `level + 1` (Infinity am Maximum). */
export function xpToNext(level: number): number {
  if (level >= P.maxLevel) return Infinity;
  return Math.round(P.xpBase * P.xpGrowth ** (level - 1));
}

/** EP gutschreiben. Gibt Level vorher/nachher zurück. */
export function addXp(p: Profile, id: MonsterId, xp: number): { levelBefore: number; levelAfter: number } {
  const m = p.monsters[id];
  if (!m) return { levelBefore: 0, levelAfter: 0 };
  const levelBefore = m.level;
  m.xp += Math.max(0, Math.round(xp));
  while (m.xp >= xpToNext(m.level)) {
    m.xp -= xpToNext(m.level);
    m.level++;
  }
  if (m.level >= P.maxLevel) m.xp = 0;
  return { levelBefore, levelAfter: m.level };
}

function reached(level: number, kind: 'staerke' | 'oefter' | 'werte') {
  return P.milestones.filter((m) => m.kind === kind && level >= m.level);
}

export function rarityPower(r: Rarity): number {
  return BALANCE.rarities[r].power;
}

/** Zuschläge in Prozent auf Lebenspunkte und Angriff. Im Duell: keine. */
export function statBonus(id: MonsterId, level: number, duel = false, rarity = true): { hp: number; attack: number } {
  if (duel) return { hp: 0, attack: 0 };
  const r = rarity ? rarityPower(monsterById(id).rarity) : 1;
  const extra = reached(level, 'werte').reduce((s, m) => s + m.value, 0);
  return {
    hp: Math.round(((level - 1) * P.hpPerLevel * r + extra) * 10) / 10,
    attack: Math.round(((level - 1) * P.attackPerLevel * r + extra) * 10) / 10,
  };
}

/** Fähigkeit mit Stärke und Ladedauer. Im Duell: festes Duell-Level, keine Seltenheit. */
export function abilitySpec(id: MonsterId, level: number, duel = false): AbilitySpec {
  const lvl = duel ? BALANCE.duel.level : level;
  const r = duel ? 1 : rarityPower(monsterById(id).rarity);
  const boost = reached(lvl, 'staerke').reduce((m, x) => m * (1 + x.value / 100), 1);
  const faster = reached(lvl, 'oefter').reduce((s, x) => s + x.value, 0);
  return {
    id: monsterById(id).ability,
    power: Math.round(r * (1 + P.abilityPerLevel * (lvl - 1)) * boost * 1000) / 1000,
    every: Math.max(2, BALANCE.abilities.every - faster),
  };
}

export function milestoneText(m: (typeof P.milestones)[number]): string {
  if (m.kind === 'staerke') return `Fähigkeit +${m.value} % stärker`;
  if (m.kind === 'oefter') return 'Fähigkeit lädt schneller';
  return `Lebenspunkte und Angriff +${m.value} %`;
}

function weighted<T>(rng: Rng, items: { item: T; weight: number }[]): T {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let r = rng() * total;
  for (const x of items) {
    r -= x.weight;
    if (r < 0) return x.item;
  }
  return items[items.length - 1].item;
}

/** Ein Monster nach Seltenheits-Gewichten ziehen. */
export function rollMonster(rng: Rng, rarities?: Rarity[]): MonsterId {
  const pool = (Object.keys(BALANCE.rarities) as Rarity[]).filter((r) => !rarities || rarities.includes(r));
  const rarity = weighted(rng, pool.map((r) => ({ item: r, weight: BALANCE.rarities[r].weight })));
  const ms = MONSTERS.filter((m) => m.rarity === rarity);
  return ms[Math.floor(rng() * ms.length)].id;
}

/** Gacha: kostet Coins. null = nicht genug Coins. */
export function pull(p: Profile, rng: Rng): PullResult | null {
  if (p.coins < BALANCE.gacha.cost) return null;
  p.coins -= BALANCE.gacha.cost;
  p.stats.pulls++;
  const monster = rollMonster(rng);
  const owned = p.monsters[monster];
  if (owned) {
    const xp = BALANCE.rewards.duplicateXp;
    return { monster, isNew: false, xp, ...addXp(p, monster, xp) };
  }
  p.monsters[monster] = { level: 1, xp: 0, nickname: monsterById(monster).label };
  return { monster, isNew: true, xp: 0, levelBefore: 0, levelAfter: 1 };
}

export function selectMonster(p: Profile, id: unknown): boolean {
  if (!isMonsterId(id) || !p.monsters[id]) return false;
  p.selected = id;
  return true;
}

function cleanText(s: unknown, max: number): string | null {
  if (typeof s !== 'string') return null;
  const t = s.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
  return t || null;
}

export function renameMonster(p: Profile, id: unknown, name: unknown): boolean {
  const n = cleanText(name, 20);
  if (!isMonsterId(id) || !p.monsters[id] || !n) return false;
  p.monsters[id]!.nickname = n;
  return true;
}

export function renamePlayer(p: Profile, name: unknown): boolean {
  const n = cleanText(name, 20);
  if (!n) return false;
  p.name = n;
  return true;
}

export function setDifficulty(p: Profile, d: unknown): boolean {
  if (!DIFFICULTIES.includes(d as Difficulty)) return false;
  p.adventure.difficulty = d as Difficulty;
  return true;
}

function grant(p: Profile, coins: number, xp: number): Reward {
  p.coins += coins;
  const monster = p.selected;
  return { coins, xp, monster, ...addXp(p, monster, xp) };
}

/** Belohnung nach einem Duell zu zweit. */
export function applyDuelResult(p: Profile, won: boolean, monster?: MonsterId): Reward {
  if (monster && p.monsters[monster]) p.selected = monster;
  const r = won ? BALANCE.rewards.duel.win : BALANCE.rewards.duel.loss;
  if (won) p.stats.duelsWon++;
  else p.stats.duelsLost++;
  return grant(p, r.coins, r.xp);
}

// ---------- Abenteuer ----------

const ADJ = ['Wilder', 'Frecher', 'Grummeliger', 'Flinker', 'Schläfriger', 'Listiger', 'Mutiger', 'Zappeliger', 'Wütender', 'Kichernder'];
const BOSS = ['Riesen', 'Ober', 'König', 'Uralt'];
const HUES = [0, 35, 70, 150, 200, 260, 310];

export function isBossStage(stage: number): boolean {
  return stage % BALANCE.adventure.bossEvery === 0;
}

export function myLevel(p: Profile): number {
  return p.monsters[p.selected]?.level ?? 1;
}

/** Der nächste Gegner – hängt nur von Stufe, eigenem Level und enemySeed ab. */
export function makeEnemy(p: Profile): Enemy {
  const A = BALANCE.adventure;
  const stage = p.adventure.stage;
  const rng = createRng((p.adventure.enemySeed ^ Math.imul(stage, 0x9e3779b1)) >>> 0);
  const boss = isBossStage(stage);
  const monster = boss ? rollMonster(rng, ['selten', 'episch', 'legendaer']) : rollMonster(rng);
  const base = Math.min(stage, myLevel(p) + A.levelAhead);
  const level = Math.max(1, Math.min(P.maxLevel + 5, base + (boss ? A.bossLevelBonus : 0)));
  const label = monsterById(monster).label;
  const name = boss ? `${BOSS[Math.floor(rng() * BOSS.length)]}-${label}` : `${ADJ[Math.floor(rng() * ADJ.length)]} ${label}`;
  return { monster, name, level, hue: HUES[Math.floor(rng() * HUES.length)], boss, stage };
}

export function paceOf(p: Profile, d: Difficulty = p.adventure.difficulty): number {
  return p.adventure.pace[d] ?? BALANCE.adventure.paceDefault[d];
}

/** Spieler (Platz 0) und Gegner (Platz 1) für einen Abenteuer-Kampf. */
export function adventureSetups(p: Profile, enemy: Enemy): [PlayerSetup, PlayerSetup] {
  const A = BALANCE.adventure;
  const mine = p.monsters[p.selected]!;
  const d = p.adventure.difficulty;
  const settings = { ...defaultSettings(), difficulty: d, hp: A.hp, hints: A.hints };
  const interval = (paceOf(p, d) * (enemy.boss ? A.bossIntervalFactor : A.intervalFactor)) / p.adventure.adapt;
  return [
    {
      name: p.name,
      monster: p.selected,
      monsterName: mine.nickname,
      settings,
      level: mine.level,
      bonus: statBonus(p.selected, mine.level),
      ability: abilitySpec(p.selected, mine.level),
    },
    {
      name: enemy.boss ? 'Boss' : `Stufe ${enemy.stage}`,
      monster: enemy.monster,
      monsterName: enemy.name,
      settings: { ...settings, hp: Math.round(A.hp * (enemy.boss ? A.bossHpFactor : 1)) },
      level: enemy.level,
      bonus: statBonus(enemy.monster, enemy.level, false, false),
      ability: abilitySpec(enemy.monster, enemy.level),
      bot: { intervalMs: Math.round(interval), jitter: A.jitter },
      hue: enemy.hue,
      boss: enemy.boss,
    },
  ];
}

/** Tempo-Messung einrechnen (ms pro richtiger Zahl). */
export function recordPace(p: Profile, d: Difficulty, msPerCorrect: number): void {
  if (!Number.isFinite(msPerCorrect) || msPerCorrect <= 0) return;
  const clamped = Math.min(180_000, Math.max(2_000, msPerCorrect));
  const old = p.adventure.pace[d];
  const w = BALANCE.adventure.paceWeight;
  p.adventure.pace[d] = Math.round(old === undefined ? clamped : old * (1 - w) + clamped * w);
}

/** Ergebnis eines Abenteuer-Kampfs verbuchen. `pace` = gemessene ms pro richtiger Zahl (oder null). */
export function applyAdventureResult(p: Profile, enemy: Enemy, won: boolean, pace: number | null, nextSeed: number): Reward {
  const A = BALANCE.adventure;
  if (pace !== null) recordPace(p, p.adventure.difficulty, pace);
  const ad = p.adventure;
  ad.adapt = Math.min(A.adapt.max, Math.max(A.adapt.min, ad.adapt + (won ? A.adapt.win : -A.adapt.loss)));
  ad.adapt = Math.round(ad.adapt * 1000) / 1000;
  let r: { coins: number; xp: number } = BALANCE.rewards.adventure.loss;
  if (won) {
    r = enemy.boss ? BALANCE.rewards.adventure.boss : BALANCE.rewards.adventure.win;
    p.stats.advWon++;
    ad.best = Math.max(ad.best, enemy.stage);
    ad.stage = enemy.stage + 1;
    ad.enemySeed = nextSeed >>> 0;
  } else {
    p.stats.advLost++;
  }
  return grant(p, r.coins, r.xp);
}

/** Prüft und repariert ein gespeichertes Profil (z. B. nach Änderungen an den Monstern). */
export function normalizeProfile(p: Profile): Profile {
  for (const id of Object.keys(p.monsters)) if (!isMonsterId(id)) delete p.monsters[id as MonsterId];
  for (const id of STARTERS) p.monsters[id] ??= { level: 1, xp: 0, nickname: monsterById(id).label };
  if (!p.monsters[p.selected]) p.selected = STARTERS[0];
  return p;
}
