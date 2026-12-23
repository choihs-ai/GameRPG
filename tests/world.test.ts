import { describe, expect, it } from 'vitest';
import { DUMMIES, LINDE_START, RAT_NEST } from '../src/content/linde';
import { SIGHTS } from '../src/content/sights';
import { hhmm, Clock } from '../src/sim/clock';
import * as S from '../src/sim/stats';
import { World } from '../src/sim/world';
import { DT, press, put, quiet, run, tiles } from './helper';

describe('무초검 (8-1)', () => {
  it('허수아비 앞에서 누르고만 있어도 300번이 2분 안에 차고 쪼개진다. 박자를 맞추면 더 빠르다', () => {
    const go = (rhythm: boolean) => {
      const w = quiet(), p = w.player; put(w, DUMMIES[1][0] - 1.1, DUMMIES[1][1]); p.face = 3;
      let t = 0, fresh = 0;
      w.step(DT, press({ attackHit: true, attack: true }));
      while (!w.dummies[1].broken && t < 600) {
        // 앞 칼이 끝날 무렵에 누른다
        const beat = rhythm && p.state === 'attack' && p.t / p.swing.time > 0.8 && p.sincePress > 0.15;
        w.step(DT, rhythm ? press({ attackHit: beat || (p.state === 'move' && p.sinceSwing > 0.2) }) : press({ attack: true })); t += DT; w.events = [];
        if (w.newDummy && !fresh) fresh = p.dummyHits;
      }
      expect(fresh).toBeLessThan(184); expect(w.story.stage).toBe('offer');
      return t;
    };
    const hold = go(false), beat = go(true);
    console.log(`허수아비 300번: 누르고 있으면 ${hold.toFixed(0)}초, 박자를 맞추면 ${beat.toFixed(0)}초`);
    expect(hold).toBeLessThan(120); expect(beat).toBeLessThan(hold * 0.6);
  });
  it('차지 공격은 세지 않는다', () => {
    const w = quiet(); put(w, DUMMIES[1][0] - 1.6, DUMMIES[1][1]); w.player.face = 3;
    w.player.state = 'charge'; w.player.t = 0.7;
    run(w, 0.5);
    expect(w.dummies[1].sinceHit).toBeLessThan(0.5);
    expect(w.player.dummyHits).toBe(0);
  });
});

describe('린데 지도', () => {
  const w = new World(tiles), ok = w.map.reach(...LINDE_START, 0.3);
  it('모든 사람 앞까지 걸어갈 수 있다', () => {
    const lost = w.npcs.filter((n) => {
      for (let a = 0; a < 12; a++) if (ok(n.x + Math.cos(a / 12 * 6.283) * 1.1, n.y + Math.sin(a / 12 * 6.283) * 1.1)) return false;
      return true;
    });
    expect(lost.map((n) => n.def.name)).toEqual([]);
  });
  it('허수아비, 쥐 굴, 건물 문, 남문까지 갈 수 있다', () => {
    const spots: Record<string, [number, number]> = { 쥐굴: [RAT_NEST.x, RAT_NEST.y], 남문: [30.5, 44], 폐허: [49, 10.6], 고물상: [9.6, 37.5] };
    DUMMIES.forEach(([x, y], i) => { spots[`허수아비 ${i}`] = [x - 1, y]; });
    for (const p of w.map.props) { const d = tiles.props[p.name]; if (d.door && !p.cell) spots[p.name] = [p.x - d.w / 64 + d.door[0] / 32, p.y + 0.6]; }
    expect(Object.entries(spots).filter(([, [x, y]]) => !ok(x, y)).map(([n]) => n)).toEqual([]);
  });
  it('돌아다니는 유저의 길이 막히지 않는다', () => {
    const bad: string[] = [];
    for (const n of w.npcs) {
      const go = (n.def.routine ?? []).flatMap((s) => ('go' in s ? [s.go] : []));
      go.forEach(([x, y], i) => {
        const [fx, fy] = go[(i + go.length - 1) % go.length], steps = Math.ceil(Math.hypot(x - fx, y - fy) / 0.2);
        for (let k = 0; k <= steps; k++) { const cx = fx + ((x - fx) * k) / steps, cy = fy + ((y - fy) * k) / steps; if (w.map.blocked(cx, cy, 0.22)) { bad.push(`${n.def.name} ${cx.toFixed(1)},${cy.toFixed(1)}`); break; } }
      });
    }
    expect(bad).toEqual([]);
  });
  it('사람 바로 앞이면 등지고 서 있어도 말을 걸 수 있다', () => {
    const w = quiet(), b = w.npcs.find((n) => n.def.id === 'bram')!; b.hold = true;
    put(w, b.x, b.y + 1.35);
    for (const face of [0, 1, 2, 3] as const) { w.player.face = face; const n = w.near; expect(n?.what === 'talk' && n.npc.def.id).toBe('bram'); }
    put(w, b.x, b.y + 1.9); expect(w.near).toBeUndefined();
  });
  it('들여다볼 것이 옆에 선 사람에게 가려지지 않는다', () => {
    const w = quiet();
    for (const s of SIGHTS) {
      let seen = false;
      for (let i = 0; i < 24 && !seen; i++) {
        const a = (i / 24) * 6.283, x = s.x + Math.cos(a) * 1.1, y = s.y + Math.sin(a) * 1.1;
        if (w.map.blocked(x, y, 0.28)) continue;
        put(w, x, y);
        for (const face of [0, 1, 2, 3] as const) { w.player.face = face; const n = w.near; seen ||= n?.what === 'look' && n.sight === s; }
      }
      expect(seen, s.id).toBe(true);
    }
  });
  it('사람이 벽 속에 서 있지 않다', () => {
    expect(w.npcs.filter((n) => !n.def.pose && w.map.blocked(n.x, n.y, 0.25)).map((n) => n.def.name)).toEqual([]);
  });
  it('아무 데나 10분을 굴러다녀도 벽에 끼지 않는다', () => {
    const q = quiet(4); let x = 0, y = 0;
    run(q, 600, (i) => {
      if (i % 40 === 0) { const a = q.rng.next() * 6.283; x = Math.cos(a); y = Math.sin(a); }
      if (i % 600 === 0) expect(ok(q.player.x, q.player.y) || !q.map.blocked(q.player.x, q.player.y, 0.27)).toBe(true);
      return press({ x, y, rollHit: i % 50 === 0 });
    });
  });
});

describe('숫자 (5장, 1-4)', () => {
  it('공식이 기획과 같다', () => {
    const s = S.newStats();
    expect(S.maxHp(s, 1)).toBe(148); expect(S.maxMp(s, 1)).toBe(62);
    expect(S.needExp(1)).toBe(40); expect(S.needExp(10)).toBeGreaterThan(2400); expect(S.needExp(10)).toBeLessThan(2600);
    expect(S.moveSpeed({ ...s, 민첩: 999 })).toBe(5.9);
    expect(S.critRate({ ...s, 행운: 999 })).toBe(0.4);
  });
  it('시계: 접속 15시 = 새벽 6시, 끝 21시 = 다음 새벽', () => {
    const c = new Clock();
    expect([hhmm(c.real), hhmm(c.asteria), c.phase]).toEqual(['15:00', '6:00', '아침']);
    c.step(3 * 60); expect([hhmm(c.real), c.phase]).toEqual(['16:00', '낮']);
    c.step(6 * 60); expect([hhmm(c.real), c.phase]).toEqual(['18:00', '저녁']);
    c.step(3 * 60); expect([hhmm(c.real), c.phase]).toEqual(['19:00', '밤']);
    expect(c.step(6 * 60)).toBe(true); expect(hhmm(c.real)).toBe('21:00');
    c.next(true); expect([c.day, hhmm(c.real), c.phase]).toEqual([2, '18:00', '저녁']);
  });
  it('레벨이 오르면 포인트 5개, 무직은 20에서 멈춘다', () => {
    const w = quiet();
    w.gainExp(40); expect([w.player.level, w.player.points]).toEqual([2, 5]);
    w.spend('체력'); expect([w.player.stats.체력, w.player.points]).toEqual([6, 4]);
    w.gainExp(1e7); expect([w.player.level, w.player.exp]).toEqual([20, 0]);
  });
  it('씨앗과 입력이 같으면 결과도 같다', () => {
    const play = () => { const w = new World(tiles, 9); put(w, 11, 10); run(w, 30, (i) => press({ x: Math.sin(i / 50), y: Math.cos(i / 70), attackHit: i % 13 === 0, rollHit: i % 90 === 0 })); return [w.player.x, w.player.y, w.player.hp, w.player.exp]; };
    expect(play()).toEqual(play());
  });
});
