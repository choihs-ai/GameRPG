import { describe, expect, it } from 'vitest';
import { DUMMIES } from '../src/content/linde';
import { NEED } from '../src/content/opening';
import { dist } from '../src/core/math';
import { pack, unpack } from '../src/core/save';
import type { SimEvent } from '../src/sim/events';
import { MASTERY, PARRY } from '../src/sim/player';
import type { Speech } from '../src/sim/speech';
import { NO_INPUT, World, type Input } from '../src/sim/world';
import { DT, foe, hunter, press, put, quiet, run, tiles } from './helper';

/** 화면이 하는 일을 흉내 낸다. 규칙이 말을 걸면 끝까지 듣고 고른다 */
class Seat {
  log: SimEvent[] = []; t = 0; pick: (labels: string[]) => number = () => 0;
  lines: string[] = [];
  constructor(readonly w: World) {}
  hear(s: Speech, done: () => void) {
    for (const l of s.lines) this.lines.push(typeof l === 'string' ? l : l[1]);
    if (s.choices) { const then = s.choices[this.pick(s.choices.map((c) => c.label))].pick(); if (then) { this.hear(then, done); return; } }
    done(); s.end?.();
  }
  talk(id: string) { const n = this.w.npcs.find((o) => o.def.id === id)!; this.hear(this.w.talk(n), () => this.w.endTalk(n)); }
  step(input: Input = NO_INPUT) {
    this.w.step(DT, input); this.t += DT;
    const ev = this.w.events; this.w.events = []; this.log.push(...ev);
    for (const e of ev) if (e.t === 'speech') { if (e.npc) this.talk(e.npc); else if (e.speech) this.hear(e.speech, () => this.w.endTalk()); }
  }
  until(what: string, ok: () => boolean, input: () => Input = () => NO_INPUT, limit = 200) { const from = this.t; while (!ok()) { this.step(input()); if (this.t - from > limit) throw new Error(`${what}에서 멈춤: ${this.w.story.stage} (${this.w.player.x.toFixed(1)}, ${this.w.player.y.toFixed(1)}) ${this.w.player.state}`); } return this.t - from; }
  /** 길을 따라 걷는다 */
  walk(x: number, y: number) {
    const p = this.w.player, trail = this.w.map.path(p.x, p.y, x, y);
    this.until('걷기', () => !trail.length, () => { const [tx, ty] = trail[0], d = dist(p.x, p.y, tx, ty); if (d < 0.2) { trail.shift(); return NO_INPUT; } return press({ x: (tx - p.x) / d, y: (ty - p.y) / d }); }, 60);
  }
}
const DOGS = ['stray_dog', 'dog_chief'];
/** 튕겨낼 줄 아는 손. miss 는 못 튕기는 비율 */
function duelist(w: World, miss = 0.3) {
  let wait = 0; const base = hunter(w, DOGS), tried = new Map<unknown, boolean>();
  return (): Input => {
    const p = w.player; wait -= DT;
    const e = w.enemies.find((o) => o.state === 'windup' && dist(o.x, o.y, p.x, p.y) < 2.6);
    if (e) {
      const left = e.act.windup - e.t;
      if (!tried.has(e) || e.t < 0.05) tried.set(e, w.rng.next() > miss);
      if (left < 0.14 && wait < 0 && p.sincePress > 0.32 && tried.get(e)) { wait = 0.4; const d = dist(e.x, e.y, p.x, p.y); return press({ x: (e.x - p.x) / d, y: (e.y - p.y) / d, attackHit: true }); }
      if (left < 0.5) return NO_INPUT;
    }
    const i = base(); return { ...i, rollHit: false };
  };
}
const fresh = (seed: number) => { const s = new Seat(new World(tiles, seed)); s.w.story.begin(); return s; };
const labels = (...want: string[]) => (have: string[]) => Math.max(0, have.findIndex((l) => want.some((k) => l.includes(k))));

/** 남문에서 브람 앞까지 */
function lose(s: Seat) {
  s.walk(30.5, 34); expect(s.w.story.stage).toBe('raid');
  s.until('습격', () => s.w.story.stage === 'saved', () => NO_INPUT, 40);
  s.until('구출', () => s.w.story.stage === 'bram', () => NO_INPUT, 10);
}
function learn(s: Seat) {
  s.pick = labels('하겠습니다', '받겠습니다', '전직한다');
  s.walk(46.4, 36.1); s.talk('bram'); expect(s.w.story.stage).toBe('train');
  s.walk(44.2, 36.1); s.walk(DUMMIES[1][0] - 1.1, DUMMIES[1][1]); s.w.player.face = 3;
  s.step(press({ attackHit: true, attack: true }));
  return s.until('허수아비', () => s.w.story.stage === 'gift', () => press({ attack: true }));
}
function spar(s: Seat) {
  const p = s.w.player;
  s.until('선물', () => s.w.story.stage === 'spar', () => NO_INPUT, 20);
  return s.until('연습', () => s.w.story.stage === 'return', () => (s.w.story.frozen || (s.w.story.now && p.sincePress > 0.4) ? press({ attackHit: true }) : NO_INPUT), 60);
}

describe('시작하는 날', () => {
  it('지고, 구해지고, 삼백 번 치고, 전직하고, 되갚는 데까지 한 번에 이어진다', () => {
    for (const seed of [3, 11, 27]) {
      const s = fresh(seed), { w } = s, p = w.player, marks: string[] = [], mark = (n: string) => marks.push(`${n} ${Math.floor(s.t / 60)}:${String(Math.floor(s.t % 60)).padStart(2, '0')}(${w.clock.asteria.toFixed(1)}시)`);
      lose(s); mark('구출'); expect(p.hp).toBeGreaterThan(0); expect(w.story.lost).toBe(true);
      learn(s); mark('전직'); s.step();
      expect([p.job, p.level]).toEqual(['무초검', 1]); expect(w.life.hiddenDay).toBe(1);
      expect(s.log.some((e) => e.t === 'notice' && e.text.startsWith('[월드 공지]'))).toBe(true);
      spar(s); mark('연습'); expect(p.level).toBe(5); expect(p.weapon.name).toBe('이 빠진 장검');
      expect(w.clock.asteria).toBeGreaterThan(17.5);
      s.walk(30.5, 33.5);
      s.until('되갚기', () => w.story.stage === 'after', duelist(w), 200); mark('끝');
      expect(p.weapon.name).toBe('이빨 자국 난 장검'); expect(p.gold).toBeGreaterThan(1500);
      expect(s.log.some((e) => e.t === 'item')).toBe(true); expect(s.log.some((e) => e.t === 'dead')).toBe(false);
      expect(s.t).toBeLessThan(60 * 9); expect(w.over).toBe(false);
      console.log(`${marks.join(', ')} | 튕김 ${p.parries}, 주저앉음 ${w.story.fell}, 숙련 ${p.mastery}, ${p.gold}G, 남은 접속 ${((1080 - w.clock.t) / 60).toFixed(1)}분`);
      const goal = w.story.goal!; expect(goal.text.length).toBeGreaterThan(3);
      // 채팅은 이어진다
      s.log = []; for (let i = 0; i < 60 * 60 && !w.over; i++) s.step(); expect(s.log.filter((e) => e.t === 'chat').length).toBeGreaterThan(3);
    }
  });
  it('가만히 서 있어도 이야기가 시작된다', () => {
    const s = fresh(5); s.until('습격', () => s.w.story.stage === 'bram', () => NO_INPUT, 90); expect(s.w.player.hp).toBeGreaterThan(0);
  });
  it('목검으로 다 잡으면 브람의 말이 달라진다', () => {
    const s = fresh(4), { w } = s; w.player.stats.힘 = 300; w.player.stats.체력 = 300; w.heal();
    s.walk(30.5, 34); s.until('사냥', () => w.story.stage === 'bram', hunter(w, DOGS), 60);
    expect(w.story.lost).toBe(false); expect(s.lines).toContain('그 목검으로 셋을.');
  });
  it('삼백 번을 안 하겠다고 해도 되고, 전직을 미뤄도 된다', () => {
    const s = fresh(6), { w } = s; lose(s); s.pick = labels('안 합니다'); s.walk(46.4, 36.1); s.talk('bram'); expect(w.story.stage).toBe('bram');
    w.story.stage = 'train'; w.player.dummyHits = NEED - 1; s.pick = labels('생각해'); s.walk(44.2, 36.1); s.walk(DUMMIES[1][0] - 1.1, DUMMIES[1][1]); w.player.face = 3;
    s.until('쪼개짐', () => w.dummies[1].broken === true, () => press({ attack: true, attackHit: w.player.state === 'move' }), 10); for (let i = 0; i < 600; i++) s.step();
    expect([w.player.job, w.story.stage, w.player.state]).toEqual(['무직', 'offer', 'move']);
    s.pick = labels('받겠습니다', '나중에'); s.talk('bram'); expect(w.player.job).toBe('무직');
    s.pick = labels('받겠습니다', '전직한다'); s.talk('bram'); expect(w.player.job).toBe('무초검');
  });
  it('되갚다가 쓰러져도 죽지 않고 일어난다', () => {
    const s = fresh(7), { w } = s; w.story.stage = 'return'; w.player.job = '무초검'; w.story.resume();
    put(w, 30.5, 34); s.until('주저앉음', () => w.story.fell > 1, () => press({ y: w.player.y < 33 ? 1 : 0 }), 120); s.until('일어남', () => w.player.state === 'move'); expect(w.player.hp).toBeGreaterThan(20);
    expect(s.log.some((e) => e.t === 'dead')).toBe(false);
  });
  it('이야기 도중에 접속 시간이 끝나지 않는다', () => {
    const s = fresh(8), { w } = s; w.story.stage = 'return'; w.player.job = '무초검'; w.story.resume(); w.clock.t = 1060; for (let i = 0; i < 60 * 60; i++) s.step(); expect(w.over).toBe(false);
  });
  it('어느 마디에서 끊겼다 이어도 갇히지 않는다', () => {
    const start = { land: 'land', raid: 'land', saved: 'land', bram: 'bram', train: 'train', offer: 'offer', gift: 'gift', spar: 'gift', return: 'return', won: 'return', after: 'after', none: 'bram' } as const;
    for (const [from, to] of Object.entries(start)) {
      const w = new World(tiles, 9); w.story.stage = from as never; if (['gift', 'spar', 'return', 'won', 'after'].includes(from)) w.player.job = '무초검'; w.player.mastery = 77; w.life.lore = ['linde'];
      const w2 = new World(tiles, 10); unpack(w2, JSON.parse(JSON.stringify(pack(w)))); w2.story.resume();
      expect(w2.story.stage, from).toBe(to); expect([w2.player.mastery, w2.life.lore]).toEqual([77, ['linde']]);
      w2.endDay(); w2.nextDay({ exchange: 0, pay: 0, job: false }); expect(w2.player.state).toBe('move'); run(w2, 2);
    }
  });
});

describe('튕겨내기', () => {
  /** 들개가 덤비기 lead 초 전에 누른다. 더 앞에 누른 것이 있으면 mash */
  const try1 = (lead: number, o: { job?: '무직'; mash?: boolean; back?: boolean } = {}) => {
    const w = quiet(2), p = w.player; put(w, 30.5, 60); p.job = o.job ?? '무초검'; p.face = o.back ? 1 : 3; p.stats.체력 = 200; w.heal();
    const e = foe(w, 'stray_dog', 32, 60, 6); e.to('chase'); e.cool = 0; const from = p.hp;
    let pressed = false;
    for (let i = 0; i < 240; i++) {
      const left = e.state === 'windup' ? e.act.windup - e.t : 9, hit = o.mash ? i % 8 === 0 : !pressed && left <= lead;
      if (hit) pressed = true;
      w.step(DT, press({ attackHit: hit, x: o.back && !pressed ? -0.01 : 0 })); if (p.parries || p.hp < from) break;
    }
    return { parried: p.parries > 0, hurt: from - p.hp, foe: e, w };
  };
  it('닿기 직전에 누르면 튕겨내고 되받아친다', () => {
    const { parried, hurt, foe: e, w } = try1(0.1); expect([parried, hurt]).toEqual([true, 0]); const hp = e.hp; run(w, 1); expect(e.hp).toBeLessThan(hp - 20);
  });
  it('너무 일찍 누르거나, 마구 누르거나, 무직이면 안 튕긴다', () => {
    expect(try1(PARRY + 0.15).parried).toBe(false); expect(try1(0, { mash: true }).parried).toBe(false); expect(try1(0.1, { job: '무직' }).parried).toBe(false);
  });
  it('벨수록 기본 공격이 바뀐다', () => {
    const w = quiet(3), p = w.player; p.job = '무초검'; const chain = MASTERY.map((m) => { p.mastery = m.at; return p.chain.length; });
    expect(chain.slice(0, 4)).toEqual([3, 4, 4, 5]); expect(p.rank).toBe(MASTERY.length); expect(w.edge).toBeGreaterThan(1.6);
    p.mastery = 599; put(w, 30.5, 60); p.face = 3; const e = foe(w, 'stray_dog', 31.6, 60, 6); e.hp = e.maxHp = 9999; run(w, 0.3, (i) => press({ attackHit: i === 0 }));
    expect(p.rank).toBe(5); expect(w.events.some((v) => v.t === 'card' && v.big === '검기')).toBe(true);
  });
});
