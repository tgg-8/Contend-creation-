import { describe, it, expect } from 'vitest';
import { run, SKILLS } from '../simulate';
import { applyPreset } from '../../shared/src/settings';

// Schutz vor versehentlichem Verstellen der Balancing-Werte.
describe('Balancing (Simulation, 150 Partien)', () => {
  it('gleich starke Spieler: fair und 10–15 Minuten', () => {
    const s = run('', [SKILLS.mittel, SKILLS.mittel], applyPreset('ausgeglichen', 1), 150);
    expect(s.winRateB).toBeGreaterThan(0.35);
    expect(s.winRateB).toBeLessThan(0.65);
    expect(s.median).toBeGreaterThan(10);
    expect(s.median).toBeLessThan(15);
  });
  it('Leichter Vorteil gleicht stark vs. durchschnittlich aus', () => {
    const s = run('', [SKILLS.stark, SKILLS.mittel], applyPreset('leicht', 1), 150);
    expect(s.winRateB).toBeGreaterThan(0.3);
    expect(s.winRateB).toBeLessThan(0.65);
  });
  it('Großer Vorteil gleicht stark vs. Anfänger aus', () => {
    const s = run('', [SKILLS.stark, SKILLS.schwach], applyPreset('gross', 1), 150);
    expect(s.winRateB).toBeGreaterThan(0.3);
    expect(s.winRateB).toBeLessThan(0.65);
  });
});
