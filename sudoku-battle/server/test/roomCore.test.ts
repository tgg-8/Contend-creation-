import { describe, it, expect } from 'vitest';
import { RoomCore, newRoom, HEARTBEAT_MS, type Out } from '../src/roomCore';
import { BALANCE } from '../../shared/src/balance';
import type { ServerMsg } from '../../shared/src/protocol';

let n = 0;
function room() {
  return new RoomCore(newRoom('ABCD', 0), () => `tok${++n}`, () => 42);
}
function roomMsgs(out: Out[], to: 0 | 1) {
  return out.filter((o) => o.to === to && o.msg.t === 'room').map((o) => (o.msg as Extract<ServerMsg, { t: 'room' }>));
}
function started() {
  const r = room();
  const a = r.join(undefined, 0);
  const b = r.join(undefined, 0);
  r.handle(0, { t: 'ready', ready: true }, 0);
  r.handle(1, { t: 'ready', ready: true }, 0);
  return { r, ta: (a.out[0].msg as { token: string }).token, tb: (b.out[0].msg as { token: string }).token };
}
function emptyCell(r: RoomCore, p: 0 | 1) {
  return r.state.game!.players[p].board.findIndex((v) => v === 0);
}

describe('Beitreten', () => {
  it('vergibt zwei Sitzplätze mit Token, dritter wird abgewiesen', () => {
    const r = room();
    expect(r.join(undefined, 0).seat).toBe(0);
    expect(r.join(undefined, 0).seat).toBe(1);
    const third = r.join(undefined, 0);
    expect(third.seat).toBeNull();
    expect(third.out[0].msg).toMatchObject({ t: 'error', code: 'voll' });
  });

  it('Token führt zurück auf denselben Sitzplatz', () => {
    const r = room();
    const a = r.join(undefined, 0);
    r.join(undefined, 0);
    const token = (a.out[0].msg as { token: string }).token;
    r.leave(0, 0);
    expect(r.join(token, 0).seat).toBe(0);
  });
});

describe('Lobby', () => {
  it('Profil wird übernommen und bereinigt', () => {
    const r = room();
    r.join(undefined, 0);
    r.handle(0, { t: 'profile', name: '  Lena\u0007  ', monster: 'kiesel', monsterName: 'x'.repeat(50) }, 0);
    const s = r.state.seats[0]!;
    expect(s.name).toBe('Lena');
    expect(s.monster).toBe('kiesel');
    expect(s.monsterName.length).toBe(20);
    r.handle(0, { t: 'profile', name: '', monster: 'drache' as never, monsterName: '' }, 0);
    expect(s.name).toBe('Lena');
    expect(s.monster).toBe('kiesel');
  });

  it('Einstellungsänderung setzt "Bereit" beider zurück', () => {
    const r = room();
    r.join(undefined, 0);
    r.join(undefined, 0);
    r.handle(0, { t: 'ready', ready: true }, 0);
    r.handle(1, { t: 'preset', preset: 'gross', favored: 1 }, 0);
    expect(r.state.seats[0]!.ready).toBe(false);
    expect(r.state.settings[1].hp).toBeGreaterThan(r.state.settings[0].hp);
    expect(r.state.preset).toEqual({ id: 'gross', favored: 1 });
    r.handle(0, { t: 'settings', player: 1, settings: { difficulty: 'leicht', hp: 120, attack: 100, hints: 3 } }, 0);
    expect(r.state.preset).toBeNull();
    expect(r.state.phase).toBe('lobby');
  });

  it('Start erst, wenn beide bereit sind; beide sehen die Einstellungen', () => {
    const r = room();
    r.join(undefined, 0);
    r.join(undefined, 0);
    const out = r.handle(0, { t: 'ready', ready: true }, 0);
    expect(r.state.phase).toBe('lobby');
    expect(roomMsgs(out, 1)[0].room.settings).toEqual(r.state.settings);
    r.handle(1, { t: 'ready', ready: true }, 0);
    expect(r.state.phase).toBe('playing');
    expect(r.state.game).not.toBeNull();
  });
});

describe('Spiel', () => {
  it('Server prüft Zahlen und schickt jedem nur sein eigenes Brett, ohne Lösung', () => {
    const { r } = started();
    const c = emptyCell(r, 0);
    const v = r.state.game!.players[0].puzzle.solution[c];
    const out = r.handle(0, { t: 'place', cell: c, value: v }, 1000);
    const m0 = roomMsgs(out, 0)[0];
    const m1 = roomMsgs(out, 1)[0];
    expect(m0.room.game!.board.board[c]).toBe(v);
    expect(m0.events[0]).toMatchObject({ t: 'correct' });
    expect(m1.room.game!.board.board).toEqual(r.state.game!.players[1].board);
    expect(JSON.stringify(out)).not.toContain('solution');
  });

  it('Verbindungsabbruch pausiert, Gift tickt in der Pause nicht, Rückkehr ohne Verlust', () => {
    const { r, tb } = started();
    const g = r.state.game!;
    g.players[1].poison = { ticksLeft: 5, nextAt: 2000, damage: 1, from: 0 };
    r.wake(1000);
    const hp = g.players[1].hp;
    const boardBefore = g.players[1].board.slice();
    r.leave(1, 1500);
    expect(r.state.phase).toBe('paused');
    // lange Pause
    r.wake(1_000_000);
    expect(g.players[1].hp).toBe(hp);
    expect(r.handle(0, { t: 'place', cell: emptyCell(r, 0), value: 1 }, 1_000_001)).toHaveLength(2);
    expect(g.players[0].stats.correct + g.players[0].stats.wrong).toBe(0);
    // zurück
    const back = r.join(tb, 2_000_000);
    expect(back.seat).toBe(1);
    expect(r.state.phase).toBe('playing');
    expect(g.players[1].board).toEqual(boardBefore);
    // Spielzeit lief nur 1500 ms + danach weiter
    r.wake(2_000_500);
    expect(g.players[1].hp).toBe(hp - 1);
  });

  it('Zustand ist JSON-serialisierbar und lässt sich wiederherstellen', () => {
    const { r } = started();
    r.handle(0, { t: 'place', cell: emptyCell(r, 0), value: 5 }, 500);
    const copy = new RoomCore(JSON.parse(JSON.stringify(r.state)), () => 'x', () => 1);
    expect(copy.viewFor(0)).toEqual(r.viewFor(0));
  });

  it('Weckzeit: Herzschlag oder nächster Gift-Tick', () => {
    const { r } = started();
    expect(r.nextWakeup(0)).toBe(HEARTBEAT_MS);
    r.state.game!.players[1].poison = { ticksLeft: 1, nextAt: 700, damage: 1, from: 0 };
    expect(r.nextWakeup(0)).toBe(700);
  });

  it('Sieg beendet das Spiel; Revanche führt beide in die Lobby mit alten Einstellungen', () => {
    const { r } = started();
    r.handle(0, { t: 'preset', preset: 'gross', favored: 1 }, 0); // in laufendem Spiel ignoriert
    const settings = JSON.parse(JSON.stringify(r.state.settings));
    r.state.game!.players[1].hp = 1;
    const c = emptyCell(r, 0);
    const out = r.handle(0, { t: 'place', cell: c, value: r.state.game!.players[0].puzzle.solution[c] }, 10);
    expect(r.state.phase).toBe('finished');
    expect(roomMsgs(out, 1)[0].room.game!.winner).toBe(0);
    r.handle(1, { t: 'rematch' }, 20);
    expect(r.state.phase).toBe('lobby');
    expect(r.state.settings).toEqual(settings);
    expect(r.state.seats.every((s) => s && !s.ready)).toBe(true);
    r.handle(0, { t: 'rematch' }, 21); // zweiter Klick schadet nicht
    expect(r.state.phase).toBe('lobby');
  });

  it('kaputte Nachrichten werden ignoriert', () => {
    const { r } = started();
    expect(r.handle(0, null, 0)).toEqual([]);
    expect(r.handle(0, { t: 'quatsch' }, 0)).toEqual([]);
    expect(() => r.handle(0, { t: 'place', cell: 'a', value: {} }, 0)).not.toThrow();
  });

  it('Balancing: Lebenspunkte kommen aus den Einstellungen', () => {
    const { r } = started();
    expect(r.state.game!.players[0].maxHp).toBe(BALANCE.settings.defaults.hp);
  });
});

describe('Monster und Belohnungen im Duell', () => {
  function finish(r: ReturnType<typeof started>['r']) {
    const g = r.state.game!;
    g.players[1].hp = 1;
    g.players[1].shield = 0;
    g.players[1].thorns = 0;
    const cell = emptyCell(r, 0);
    r.handle(0, { t: 'place', cell, value: g.players[0].puzzle.solution[cell] }, 0);
    expect(r.state.phase).toBe('finished');
  }

  it('Duell nutzt Duell-Werte: gleiche Fähigkeitsstärke, Level aus der Einstellung', () => {
    const { r } = started();
    const [a, b] = r.state.game!.players;
    expect(a.level).toBe(BALANCE.duel.level);
    expect(a.ability!.power).toBe(b.ability!.power);
    expect(a.bonus).toBeUndefined();
  });

  it('Belohnung nur einmal und nur mit zwei verschiedenen Profilen', () => {
    const r = room();
    r.join(undefined, 0);
    r.join(undefined, 0);
    r.handle(0, { t: 'profile', name: 'A', monster: 'blubb', monsterName: 'A', profile: 'P1' }, 0);
    r.handle(1, { t: 'profile', name: 'B', monster: 'glimmi', monsterName: 'B', profile: 'P2' }, 0);
    r.handle(0, { t: 'ready', ready: true }, 0);
    r.handle(1, { t: 'ready', ready: true }, 0);
    finish(r);
    const jobs = r.takeRewardJobs();
    expect(jobs.map((j) => [j.seat, j.profile, j.won, j.monster])).toEqual([[0, 'P1', true, 'blubb'], [1, 'P2', false, 'glimmi']]);
    expect(jobs[0].key).toBe(jobs[1].key);
    expect(r.takeRewardJobs()).toEqual([]);
    const out = r.setReward(0, { coins: 2, xp: 60, monster: 'blubb', levelBefore: 1, levelAfter: 2 });
    expect(roomMsgs(out, 0)[0].room.reward?.coins).toBe(2);
    expect(roomMsgs(out, 1)[0].room.reward).toBeNull();
    // Revanche: neue Partie, neue Kennung
    r.handle(0, { t: 'rematch' }, 0);
    expect(r.viewFor(0).reward).toBeNull();
  });

  it('gleiches Profil auf beiden Plätzen bekommt nichts', () => {
    const r = room();
    r.join(undefined, 0);
    r.join(undefined, 0);
    r.handle(0, { t: 'profile', name: 'A', monster: 'blubb', monsterName: 'A', profile: 'P1' }, 0);
    r.handle(1, { t: 'profile', name: 'B', monster: 'blubb', monsterName: 'B', profile: 'P1' }, 0);
    r.handle(0, { t: 'ready', ready: true }, 0);
    r.handle(1, { t: 'ready', ready: true }, 0);
    finish(r);
    expect(r.takeRewardJobs()).toEqual([]);
  });

  it('Profil-Code wird nie verschickt', () => {
    const r = room();
    r.join(undefined, 0);
    const out = r.handle(0, { t: 'profile', name: 'A', monster: 'blubb', monsterName: 'A', profile: 'GEHEIMGEHEIM1234' }, 0);
    expect(JSON.stringify(out)).not.toContain('GEHEIM');
  });
});
