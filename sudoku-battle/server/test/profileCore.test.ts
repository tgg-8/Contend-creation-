import { describe, it, expect } from 'vitest';
import { ProfileCore, newProfileState } from '../src/profileCore';
import { BALANCE } from '../../shared/src/balance';
import type { ServerMsg } from '../../shared/src/protocol';

let seed = 1;
function core() {
  return new ProfileCore(newProfileState(123), () => ++seed);
}
function room(msgs: ServerMsg[]) {
  const m = msgs.find((x) => x.t === 'room') as Extract<ServerMsg, { t: 'room' }>;
  return m.room;
}

describe('Profil-API', () => {
  it('get liefert Profil und nächsten Gegner', () => {
    const c = core();
    const r = c.api('get', {});
    expect(r.status).toBe(200);
    const view = (r.body as { view: { profile: { coins: number }; enemy: { stage: number }; fightActive: boolean } }).view;
    expect(view.profile.coins).toBe(0);
    expect(view.enemy.stage).toBe(1);
    expect(view.fightActive).toBe(false);
  });

  it('Ziehen nur mit genug Coins', () => {
    const c = core();
    expect(c.api('pull', {}).status).toBe(400);
    c.profile.coins = BALANCE.gacha.cost;
    const r = c.api('pull', {});
    expect(r.status).toBe(200);
    expect(c.profile.coins).toBe(0);
  });

  it('Auswahl, Namen, Schwierigkeit werden geprüft', () => {
    const c = core();
    expect(c.api('select', { monster: 'drachi' }).status).toBe(400);
    expect(c.api('select', { monster: 'wuschel' }).status).toBe(200);
    expect(c.profile.selected).toBe('wuschel');
    expect(c.api('rename', { monster: 'wuschel', name: '  Flausch\u0007 ' }).status).toBe(200);
    expect(c.profile.monsters.wuschel!.nickname).toBe('Flausch');
    expect(c.api('name', { name: 'x'.repeat(50) }).status).toBe(200);
    expect(c.profile.name.length).toBe(20);
    expect(c.api('difficulty', { difficulty: 'unmoeglich' }).status).toBe(400);
    expect(c.api('difficulty', { difficulty: 'schwer' }).status).toBe(200);
  });

  it('Duell-Belohnung wird je Partie nur einmal verbucht', () => {
    const c = core();
    expect(c.api('duel-result', { won: true, monster: 'glimmi', key: 'ABCD:x:1' }).status).toBe(200);
    expect(c.api('duel-result', { won: true, monster: 'glimmi', key: 'ABCD:x:1' }).status).toBe(400);
    expect(c.profile.coins).toBe(BALANCE.rewards.duel.win.coins);
  });
});

describe('Abenteuer-Kampf', () => {
  it('startet, nimmt Zahlen an und schickt nie die Lösung', () => {
    const c = core();
    c.connect(0);
    const v = room(c.handle({ t: 'adv-start' }, 0));
    expect(v.mode).toBe('abenteuer');
    expect(v.phase).toBe('playing');
    expect(v.game!.players[1].bot).toBe(true);
    const g = c.state.fight!.game;
    const cell = g.players[0].board.findIndex((x) => x === 0);
    const out = room(c.handle({ t: 'place', cell, value: g.players[0].puzzle.solution[cell] }, 100));
    expect(out.game!.board.board[cell]).not.toBe(0);
    expect(JSON.stringify(c.roomView())).not.toContain('solution');
  });

  it('der Gegner handelt mit der Zeit, Trennung pausiert', () => {
    const c = core();
    c.connect(0);
    c.handle({ t: 'adv-start' }, 0);
    const interval = c.state.fight!.game.players[1].bot!.intervalMs;
    const ev = c.wake(interval * 3);
    expect(ev.length).toBeGreaterThan(0);
    c.disconnect(interval * 3);
    expect(c.state.fight!.phase).toBe('paused');
    const t = c.state.fight!.game.time;
    c.wake(interval * 100);
    expect(c.state.fight!.game.time).toBe(t);
    expect(c.nextWakeup(0)).toBeNull();
    c.connect(interval * 100);
    expect(c.state.fight!.phase).toBe('playing');
  });

  it('Sieg: Coins, EP, nächste Stufe; zweiter Start = neuer Gegner', () => {
    const c = core();
    c.connect(0);
    c.handle({ t: 'adv-start' }, 0);
    const g = c.state.fight!.game;
    g.players[1].hp = 1;
    g.players[1].shield = 0;
    const cell = g.players[0].board.findIndex((x) => x === 0);
    const v = room(c.handle({ t: 'place', cell, value: g.players[0].puzzle.solution[cell] }, 10));
    expect(v.phase).toBe('finished');
    expect(v.reward).toMatchObject({ coins: BALANCE.rewards.adventure.win.coins, xp: BALANCE.rewards.adventure.win.xp });
    expect(c.profile.adventure.stage).toBe(2);
    expect(c.view().fightActive).toBe(false);
    const v2 = room(c.handle({ t: 'adv-start' }, 20));
    expect(v2.phase).toBe('playing');
    expect(v2.stage).toBe(2);
  });

  it('Aufgeben zählt als Niederlage, Stufe bleibt', () => {
    const c = core();
    c.connect(0);
    c.handle({ t: 'adv-start' }, 0);
    const v = room(c.handle({ t: 'give-up' }, 10));
    expect(v.phase).toBe('finished');
    expect(v.game!.winner).toBe(1);
    expect(c.profile.adventure.stage).toBe(1);
    expect(c.profile.stats.advLost).toBe(1);
  });

  it('während eines Kampfs kein Monsterwechsel', () => {
    const c = core();
    c.connect(0);
    c.handle({ t: 'adv-start' }, 0);
    expect(c.api('select', { monster: 'glimmi' }).status).toBe(400);
  });
});
