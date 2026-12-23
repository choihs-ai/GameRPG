import { describe, expect, it } from 'vitest';
import { FORGE, FORGE_HEAT, GEAR, MAX_PLUS, MELT, forged, gradeOf } from '../src/content/gear';
import { dist } from '../src/core/math';
import { pack, unpack } from '../src/core/save';
import { FULL } from '../src/sim/cut';
import type { SimEvent } from '../src/sim/events';
import { HOP, SCRAP } from '../src/sim/loot';
import { NO_INPUT, World } from '../src/sim/world';
import { DT, foe, press, put, quiet, run, tiles } from './helper';

const SWORD = '이빨 자국 난 장검';
/** 이야기가 끝난 무초검 */
function ready(seed = 1) {
  const w = quiet(seed), p = w.player;
  w.story.stage = 'after'; w.field.wait = 1e9; p.job = '무초검'; p.level = 7; p.stats.힘 = 35; p.mastery = 24;
  w.loot.gain(SWORD); w.loot.wear(SWORD); w.heal(); put(w, 20, 53);
  return w;
}
const during = (w: World, seconds: number, input = NO_INPUT) => { const all: SimEvent[] = []; for (let i = 0; i < seconds / DT; i++) { w.step(DT, i ? NO_INPUT : input); all.push(...w.events); w.events = []; } return all; };

describe('장비', () => {
  it('떨어진 것은 튀어 올랐다가 가까이 가면 따라온다', () => {
    const w = ready(), p = w.player;
    w.loot.drop('번개검', 1, p.x + 2, p.y);
    during(w, HOP * 0.5); expect(p.own).not.toContain('번개검');
    during(w, 2); expect(p.own).toContain('번개검'); expect(w.loot.drops).toHaveLength(0);
  });
  it('안 나올수록 잘 나와서 끝없이 허탕 치지는 않는다', () => {
    let worst = 0, fine = 0, all = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const w = ready(seed); let since = 0;
      for (let i = 0; i < 400; i++) {
        const e = foe(w, 'horned_rabbit', 30, 60, 5); e.pays = true; w.enemies = []; w.loot.drops = []; w.loot.fall(e); since++;
        for (const d of w.loot.drops) if (d.id !== SCRAP) { worst = Math.max(worst, since); since = 0; all++; if (gradeOf(d.id) >= 2) fine++; }
      }
      worst = Math.max(worst, since);
    }
    expect(worst).toBeLessThan(110); expect(fine / all).toBeGreaterThan(0.12); expect(fine / all).toBeLessThan(0.45);
  });
  it('같은 것을 또 얻으면 남는 것으로 세고, 팔거나 녹이면 남는 것부터 나간다', () => {
    const w = ready(), p = w.player;
    w.loot.gain('쌍날검'); w.loot.gain('쌍날검'); expect(p.spare.쌍날검).toBe(1);
    p.plus.쌍날검 = 3;
    const first = w.loot.price('쌍날검'); w.loot.sell('쌍날검');
    expect(p.spare.쌍날검).toBeUndefined(); expect(p.own).toContain('쌍날검'); expect(p.plus.쌍날검).toBe(3);
    // 하나 풀렸으니 값은 내렸지만 강화한 것은 더 비싸다
    expect(first).toBeGreaterThan(0); expect(w.loot.price('쌍날검')).toBeLessThan(first * 1.24);
  });
  it('낀 것을 팔면 남은 것 가운데 가장 센 것을 낀다. 하나뿐인 무기는 못 내놓는다', () => {
    const w = ready(), p = w.player;
    w.loot.gain('번개검'); w.loot.wear('번개검'); expect(w.loot.part('번개검')).toBe(true); expect(p.worn.무기).toBe(SWORD);
    p.own = [SWORD, '초보자의 옷']; expect(w.loot.part(SWORD)).toBe(false); expect(p.own).toContain(SWORD);
  });
});

describe('강화', () => {
  it('붙을 때까지 두드리면 붙고, 떨어지거나 부서지지 않는다', () => {
    const w = ready(3), p = w.player; p.gold = 1e7; p.scrap = 1e5;
    let last = 0, tries = 0;
    while (p.plus[SWORD] !== MAX_PLUS) {
      const gold = p.gold, scrap = p.scrap, step = FORGE[last], chance = w.loot.chance(SWORD), heat = w.loot.heat[SWORD] ?? 0;
      expect(chance).toBeCloseTo(Math.min(1, step.chance + heat * FORGE_HEAT), 6);
      const got = w.loot.forge(SWORD); tries++;
      expect(gold - p.gold).toBe(step.gold); expect(scrap - p.scrap).toBe(step.scrap);
      expect(p.plus[SWORD] ?? 0).toBe(got === 'up' ? last + 1 : last); last = p.plus[SWORD] ?? 0;
      expect(tries).toBeLessThan(80);
    }
    expect(w.loot.force).toBeCloseTo(forged(SWORD, 10), 6); expect(w.loot.canForge(SWORD)).toBe(false);
  });
  it('모자라면 아무것도 안 든다', () => {
    const w = ready(), p = w.player; p.gold = 100; p.scrap = 9;
    expect(w.loot.forge(SWORD)).toBe('short'); expect([p.gold, p.scrap]).toEqual([100, 9]);
  });
  it('+7 부터는 모두에게 알려진다', () => {
    const w = ready(5), p = w.player; p.gold = 1e7; p.scrap = 1e5; p.plus[SWORD] = 5;
    while (p.plus[SWORD] < 6) w.loot.forge(SWORD);
    expect(w.events.some((e) => e.t === 'notice')).toBe(false);
    while (p.plus[SWORD] < 7) w.loot.forge(SWORD);
    expect(w.events.some((e) => e.t === 'notice' && e.text.includes('+7'))).toBe(true);
  });
  it('녹이면 등급만큼 쇳조각이 나온다. 끼고 있는 것은 목록에 없다', () => {
    const w = ready(), p = w.player; w.loot.gain('번개검'); w.loot.gain('번개검');
    expect(w.loot.meltable.map((m) => m.id)).not.toContain(SWORD);
    expect(w.loot.meltable.find((m) => m.id === '번개검')!.count).toBe(2);
    const n = p.scrap; expect(w.loot.melt('번개검')).toBe(MELT[GEAR.번개검.grade]); expect(p.scrap).toBe(n + 9); expect(p.own).toContain('번개검');
  });
  it('대장장이에게 말을 걸면 창이 열리고, 저장했다 불러와도 강화 수치와 보정이 남는다', () => {
    const w = ready(), n = w.npcs.find((o) => o.def.id === 'smith')!, said = w.talk(n);
    said.choices![0].pick(); w.endTalk(n);
    expect(w.events.some((e) => e.t === 'forge' && e.what === 'up')).toBe(true);
    w.player.plus[SWORD] = 4; w.loot.heat[SWORD] = 2; w.player.scrap = 17;
    const b = new World(tiles, 2); unpack(b, JSON.parse(JSON.stringify(pack(w))));
    expect([b.player.plus[SWORD], b.loot.heat[SWORD], b.player.scrap, b.player.worn.무기]).toEqual([4, 2, 17, SWORD]);
  });
});

describe('한칼', () => {
  it('기세가 다 차야 나가고, 지나간 자리에 있던 것이 모두 베인다', () => {
    const w = ready(), p = w.player; p.face = 3;
    const row = [1.5, 2.6, 3.8, 5].map((x) => foe(w, 'horned_rabbit', p.x + x, p.y + (x % 1) * 0.6, 5)), aside = foe(w, 'horned_rabbit', p.x + 2, p.y + 3.5, 5);
    p.fury = FULL - 1; during(w, 0.1, press({ cutHit: true })); expect(w.cut.on).toBeUndefined();
    p.fury = FULL; const from = p.x, hp = p.hp;
    during(w, 1.6, press({ cutHit: true }));
    expect(row.every((e) => !e.alive)).toBe(true); expect(aside.alive).toBe(true);
    expect(p.x - from).toBeGreaterThan(3); expect(p.fury).toBe(0); expect(p.hp).toBe(hp); expect(w.cut.on).toBeUndefined();
  });
});

describe('들판의 사건', () => {
  it('떼를 다 잡으면 장비와 골드가 나온다', () => {
    const w = ready(7), p = w.player; w.field.wait = 0; (w.field as unknown as { deck: string[] }).deck = ['horde'];
    run(w, 1); const { now } = w.field; expect(now?.what).toBe('horde'); expect(now!.foes.length).toBeGreaterThan(5);
    const gold = p.gold; put(w, now!.foes[0].x + 3, now!.foes[0].y); run(w, 0.2); expect(now!.met).toBe(true);
    for (const e of now!.foes) w.wound(e, 1e5, { angle: 0, push: 0 });
    const ev = during(w, 0.5);
    expect(w.field.done).toBe(1); expect(p.gold).toBeGreaterThan(gold); expect(ev.some((e) => e.t === 'drop' && e.id !== SCRAP)).toBe(true);
  });
  it('안 가면 사라지고 다음 일이 온다', () => {
    const w = ready(9); w.field.wait = 0; (w.field as unknown as { deck: string[] }).deck = ['named', 'horde'];
    run(w, 1); const one = w.field.now!; expect(one.what).toBe('named');
    // 싸움이 안 붙게 멀리 가 있는다
    put(w, 30.5, 47); for (const e of one.foes) { e.homeX = e.x = 80; e.homeY = e.y = 110; }
    run(w, one.limit + 3); expect(w.field.now).not.toBe(one); expect(w.enemies).not.toContain(one.foes[0]);
    run(w, 80); expect(w.field.now).toBeDefined(); expect(dist(w.field.now!.foes[0].x, w.field.now!.foes[0].y, w.player.x, w.player.y)).toBeLessThan(45);
  });
});
