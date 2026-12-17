import { describe, it, expect } from 'vitest';
import { abilityMatrix, run, runAdventure, simulateGame, SKILLS } from '../simulate';
import { applyPreset } from '../../shared/src/settings';

// Schutz vor versehentlichem Verstellen der Balancing-Werte.
describe('Balancing (Simulation)', () => {
  it('gleich starke Spieler: fair und 10–15 Minuten', () => {
    const s = run('', [SKILLS.mittel, SKILLS.mittel], applyPreset('ausgeglichen', 1), 200);
    expect(s.winRateB).toBeGreaterThan(0.35);
    expect(s.winRateB).toBeLessThan(0.65);
    expect(s.median).toBeGreaterThan(9.5);
    expect(s.median).toBeLessThan(15);
  });
  it('Leichter Vorteil gleicht stark vs. durchschnittlich aus', () => {
    const s = run('', [SKILLS.stark, SKILLS.mittel], applyPreset('leicht', 1), 200);
    expect(s.winRateB).toBeGreaterThan(0.28);
    expect(s.winRateB).toBeLessThan(0.65);
  });
  it('Großer Vorteil gleicht stark vs. Anfänger aus', () => {
    const s = run('', [SKILLS.stark, SKILLS.schwach], applyPreset('gross', 1), 200);
    expect(s.winRateB).toBeGreaterThan(0.28);
    expect(s.winRateB).toBeLessThan(0.65);
  });
  it('im Duell ist keine Fähigkeit klar besser (Siegquote 38–62 %)', () => {
    for (const r of abilityMatrix(300)) {
      expect(r.winRate, r.monster).toBeGreaterThan(0.38);
      expect(r.winRate, r.monster).toBeLessThan(0.62);
    }
  });
  it('auch zwei Verteidigungs-Monster werden in vernünftiger Zeit fertig', () => {
    const eq = applyPreset('ausgeglichen', 1);
    const ms = Array.from({ length: 60 }, (_, i) => simulateGame([SKILLS.mittel, SKILLS.mittel], eq, 300 + i * 13, ['blubb', 'wuschel']).minutes).sort((a, b) => a - b);
    expect(ms[30]).toBeLessThan(20);
    expect(ms[57]).toBeLessThan(28);
  });
  it('Abenteuer: man gewinnt meistens, aber nicht immer – auch nach vielen Kämpfen', () => {
    const a = runAdventure('', SKILLS.mittel, 'mittel', 12, 50);
    expect(a.winRate).toBeGreaterThan(0.55);
    expect(a.winRate).toBeLessThan(0.82);
    expect(a.lateWin).toBeGreaterThan(0.45);
    expect(a.medianMinutes).toBeGreaterThan(3);
    expect(a.medianMinutes).toBeLessThan(10);
  });
});
