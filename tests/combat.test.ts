import { describe, expect, it } from 'vitest';
import { dist, RIGHT } from '../src/core/math';
import { DT, press, put, quiet, rat, run } from './helper';
import { World } from '../src/sim/world';
import { tiles } from './helper';

/** 훈련장 밖 빈 땅 */
const OPEN: [number, number] = [30.5, 38];

describe('3타 콤보 (10-3)', () => {
  it('계속 누르면 0.28 / 0.28 / 0.42초 간격으로 이어진다', () => {
    const w = quiet(); put(w, ...OPEN);
    const starts: number[] = [];
    let was = 'move', t = 9;
    for (let i = 0; i < 120; i++) {
      w.step(DT, press({ attackHit: true, attack: true }));
      const p = w.player;
      if (p.state === 'attack' && (was !== 'attack' || p.t < t)) starts.push(i * DT);
      was = p.state; t = p.t;
    }
    const gaps = starts.slice(1, 5).map((s, i) => s - starts[i]);
    [0.28, 0.28, 0.42, 0.28].forEach((want, i) => expect(Math.abs(gaps[i] - want)).toBeLessThan(DT * 1.5));
  });
  it('앞쪽 60% 에 너무 일찍 누른 것은 버린다', () => {
    const w = quiet(); put(w, ...OPEN);
    w.step(DT, press({ attackHit: true }));
    w.step(DT, press({ attackHit: true }));
    run(w, 0.4);
    expect(w.player.state).toBe('move');
    expect(w.player.combo).toBe(0);
  });
  it('뒤쪽 40% 에 누르면 다음 타가 나간다', () => {
    const w = quiet(); put(w, ...OPEN);
    w.step(DT, press({ attackHit: true }));
    run(w, 0.2);
    w.step(DT, press({ attackHit: true }));
    run(w, 0.12);
    expect(w.player.combo).toBe(1);
    expect(w.player.state).toBe('attack');
  });
  it('1레벨 쥐는 콤보 한 번이면 쓰러진다', () => {
    let down = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const w = quiet(seed); put(w, ...OPEN); w.player.face = RIGHT;
      const e = rat(w, OPEN[0] + 1.1, OPEN[1]);
      run(w, 1.5, (i) => press({ attackHit: i % 5 === 0 && w.player.combo < 3 && i < 70 }));
      if (!e.alive) down++;
    }
    expect(down).toBeGreaterThanOrEqual(16);
  });
  it('3타가 1타보다 멀리 밀어낸다', () => {
    const push = (combo: number) => {
      const w = quiet(); put(w, ...OPEN); w.player.face = RIGHT;
      const e = rat(w, OPEN[0] + 1, OPEN[1]); e.hp = e.maxHp = 9999;
      w.player.combo = combo - 1; w.player.sinceSwing = combo ? 0 : 9;
      w.step(DT, press({ attackHit: true }));
      let far = 0; const x = e.x;
      run(w, 0.45, () => { far = Math.max(far, e.x - x); return press({}); });
      return far;
    };
    expect(push(2)).toBeGreaterThan(push(0) * 1.8);
    expect(push(2)).toBeGreaterThan(0.9);
    expect(push(2)).toBeLessThan(1.5);
  });
  it('히트스톱은 1타 50ms, 3타 100ms', () => {
    for (const [combo, want] of [[0, 0.05], [2, 0.1]] as const) {
      const w = quiet(); put(w, ...OPEN); w.player.face = RIGHT;
      const e = rat(w, OPEN[0] + 1, OPEN[1]); e.hp = e.maxHp = 9999;
      w.player.stats.행운 = -25; // 치명타 0%
      w.player.combo = combo - 1; w.player.sinceSwing = combo ? 0 : 9;
      w.step(DT, press({ attackHit: true }));
      let top = 0;
      run(w, 0.5, () => { top = Math.max(top, w.freeze); return press({}); });
      expect(top).toBeCloseTo(want, 5);
    }
  });
});

describe('차지', () => {
  it('빈 곳에서 길게 누르면 모으고 놓으면 나간다', () => {
    const w = quiet(); put(w, ...OPEN);
    w.step(DT, press({ attackHit: true, attack: true }));
    run(w, 1.1, press({ attack: true }));
    expect(w.player.state).toBe('charge');
    w.step(DT, press({}));
    expect(w.player.state).toBe('release');
  });
  it('덜 모으고 놓으면 아무 일도 없다', () => {
    const w = quiet(); put(w, ...OPEN);
    w.step(DT, press({ attackHit: true, attack: true }));
    run(w, 0.5, press({ attack: true }));
    w.step(DT, press({}));
    expect(w.player.state).toBe('move');
  });
});

describe('구르기 (10-3)', () => {
  it('0.35초에 3타일', () => {
    const w = quiet(); put(w, 30.5, 36);
    w.step(DT, press({ y: 1, rollHit: true }));
    let t = DT;
    while (w.player.state === 'roll') { w.step(DT, press({})); t += DT; }
    expect(w.player.y - 36).toBeGreaterThan(2.8); expect(w.player.y - 36).toBeLessThan(3.25);
    expect(Math.abs(t - 0.35)).toBeLessThan(DT * 1.5);
  });
  it('쿨타임 0.7초', () => {
    const w = quiet(); put(w, 30.5, 28);
    w.step(DT, press({ y: 1, rollHit: true }));
    const starts = [0]; let was = 'roll';
    for (let i = 1; i < 100; i++) { w.step(DT, press({ y: 1, rollHit: true })); if (w.player.state === 'roll' && was !== 'roll') starts.push(i * DT); was = w.player.state; }
    expect(Math.abs(starts[1] - 0.7)).toBeLessThan(DT * 2.5);
  });
  it('공격 도중에도 바로 구를 수 있다', () => {
    const w = quiet(); put(w, ...OPEN);
    w.step(DT, press({ attackHit: true })); run(w, 0.05);
    w.step(DT, press({ rollHit: true, y: -1 }));
    expect(w.player.state).toBe('roll');
  });

  const dodge = (lead: number) => {
    const w = quiet(3); put(w, 30.5, 36);
    const e = rat(w, 30.5 - 1.6, 36);
    e.to('windup'); e.aim = 0;
    const strikeAt = e.kind.windup; let t = 0, rolled = false;
    w.step(DT, press({}));
    for (let i = 0; i < 60; i++) {
      t = e.state === 'windup' ? e.t : t + DT;
      const go = !rolled && t >= strikeAt - lead; if (go) rolled = true;
      w.step(DT, press({ y: go ? 1 : 0, rollHit: go }));
      if (w.slow > 0) return { w, just: true };
    }
    return { w, just: false };
  };
  it('딱 맞춰 구르면 느려지고 다음 공격이 2배', () => {
    const got = [0, 0.02, 0.04, 0.06, 0.08, 0.1].map(dodge);
    const just = got.filter((g) => g.just);
    expect(just.length).toBeGreaterThanOrEqual(3);
    expect(just[0].w.slow).toBeGreaterThan(0.35);
    expect(just[0].w.player.boost).toBe(true);
    expect(just[0].w.player.hp).toBe(just[0].w.maxHp);
  });
  it('가만히 있으면 맞고 0.6초 무적', () => {
    const w = quiet(3); put(w, 30.5, 36);
    const e = rat(w, 28.9, 36); e.to('windup'); e.aim = 0;
    while (w.player.hp === w.maxHp && w.clock.t < 2) w.step(DT, press({}));
    expect(w.maxHp - w.player.hp).toBeGreaterThan(5);
    expect(w.player.safe).toBeGreaterThan(0.55);
  });
});

describe('적', () => {
  it('예고 0.45초 뒤에 덤빈다', () => {
    const w = quiet(5); put(w, 30.5, 36); rat(w, 27, 36);
    let start = 0;
    for (let i = 0; i < 600; i++) {
      w.step(DT, press({}));
      const e = w.enemies[0];
      if (e.state === 'windup' && !start) start = w.clock.t;
      if (e.state === 'strike') { expect(Math.abs(w.clock.t - start - 0.45)).toBeLessThan(DT * 1.5); return; }
    }
    throw new Error('쥐가 덤비지 않았다');
  });
  it('여럿이어도 둘까지만 동시에 덤빈다', () => {
    const w = quiet(7); put(w, 30.5, 36); w.player.stats.체력 = 9999; w.heal();
    for (let i = 0; i < 6; i++) rat(w, 27 + i * 1.2, 33);
    let most = 0;
    run(w, 20, () => { most = Math.max(most, w.enemies.filter((e) => e.state === 'windup' || e.state === 'strike').length); return press({}); });
    expect(most).toBe(2);
  });
  it('죽으면 광장에서 깨어나고 경험치를 조금 잃는다', () => {
    const w = quiet(); put(w, 30.5, 36); w.player.exp = 30; w.player.hp = 1;
    const e = rat(w, 29, 36); e.to('windup'); e.aim = 0;
    run(w, 5);
    expect(w.player.state).toBe('move');
    expect(w.player.exp).toBe(28);
    expect(w.player.hp).toBe(w.maxHp);
  });
});

describe('사람처럼 싸우는 봇', () => {
  it('하수도 쥐를 잡아 3분 안에 3레벨이 되고 죽지 않는다', () => {
    const w = new World(tiles, 11), p = w.player; put(w, 11, 10);
    let deaths = 0, t3 = 0, wait = 0;
    for (let i = 0; i < 60 * 240 && !t3; i++) {
      const e = w.enemies.filter((o) => o.alive).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0];
      let x = 0, y = 0, attackHit = false, rollHit = false;
      const danger = w.enemies.find((o) => o.state === 'windup' && o.t > 0.3 && dist(o.x, o.y, p.x, p.y) < 2.2);
      if (danger && --wait < 0) { const a = Math.atan2(p.y - danger.y, p.x - danger.x) + 1.4; x = Math.cos(a); y = Math.sin(a); rollHit = true; wait = 20; }
      else if (e) {
        const d = dist(e.x, e.y, p.x, p.y);
        if (d > 1.3) { x = (e.x - p.x) / d; y = (e.y - p.y) / d; }
        attackHit = d < 1.8 && i % 9 === 0;
      }
      w.step(DT, press({ x, y, attackHit, rollHit }));
      deaths += w.events.filter((v) => v.t === 'dead').length; w.events = [];
      if (p.level >= 3) t3 = w.clock.t;
    }
    console.log(`3레벨까지 ${t3.toFixed(0)}초, 잡은 쥐 ${p.kills}, 피한 횟수 ${p.dodges}, 맞은 양 ${p.hurtSum}`);
    expect(deaths).toBe(0);
    expect(t3).toBeGreaterThan(30); expect(t3).toBeLessThan(200);
  });
});
