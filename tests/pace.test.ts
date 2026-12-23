import { describe, expect, it } from 'vitest';
import { GEAR } from '../src/content/gear';
import { dist } from '../src/core/math';
import { World } from '../src/sim/world';
import { regular } from './bot';
import { DT, Seat, tiles } from './helper';

/** 심심할 틈이 없는지 재는 검사. PACE=1 로 돌리면 분 단위로 적는다 */
const LOUD = !!process.env.PACE, /** 아무 일도 없는 시간이 이보다 길면 안 된다. 목표는 60초다 (19장) */ DULL = 75, SPOTS: [number, number][] = [[21, 52], [44, 51], [40, 67], [19, 73], [20, 86], [46, 82], [52, 82]];

function play(seed: number, from: number, setup: (w: World) => void) {
  const w = new World(tiles, seed), p = w.player, seat = new Seat(w);
  w.story.stage = 'after'; p.job = '무초검'; p.points = 0; setup(w); w.clock.t = from; w.heal();
  p.x = p.px = 30.5; p.y = p.py = 47;
  const bot = regular(w, ['horned_rabbit', 'field_rat', 'stray_dog', 'scarecrow', 'sewer_rat'], SPOTS);
  const good: [number, string][] = [], born = new Map<number, number>(), ttk: number[] = [];
  const n = { fight: 0, walk: 0, idle: 0, hurt: 0, dead: 0, gear: 0, rare: 0, cut: 0, cutKills: 0, parry: 0, done: 0 };
  while (!w.over) {
    const done = w.field.done, on = w.cut.on, kills = p.kills;
    seat.step(bot());
    // 맞는 순간 멈칫하는 동안에도 사람의 시간은 흐른다
    const t = n.fight + n.walk + n.idle;
    if (on && !w.cut.on) n.cutKills += p.kills - kills;
    for (const e of seat.log) {
      if (e.t === 'levelUp') good.push([t, `레벨 ${p.level}`]);
      else if (e.t === 'gear') { n.gear++; if (GEAR[e.id].grade !== '일반' && GEAR[e.id].grade !== '고급') n.rare++; good.push([t, `${GEAR[e.id].grade} ${e.id}${e.had ? '(또)' : ''}`]); }
      else if (e.t === 'cut' && e.what === 'burst') { n.cut++; good.push([t, '한칼']); }
      else if (e.t === 'card') good.push([t, e.big]);
      else if (e.t === 'parry') n.parry++;
      else if (e.t === 'dead') { n.dead++; good.push([t, '죽음']); }
      else if (e.t === 'number' && e.kind === 'hurt') n.hurt++;
    }
    if (w.field.done > done) { n.done++; good.push([t, '사건 끝']); }
    for (const e of w.enemies) { if (e.hp < e.maxHp && !born.has(e.id)) born.set(e.id, t); if (!e.alive && born.has(e.id) && born.get(e.id)! >= 0) { if (!e.crowned) ttk.push(t - born.get(e.id)!); born.set(e.id, -1); } }
    seat.log = [];
    if (w.enemies.some((e) => e.angry && dist(e.x, e.y, p.x, p.y) < 5)) n.fight += DT; else if (p.speed > 0.5) n.walk += DT; else n.idle += DT;
  }
  const total = n.fight + n.walk + n.idle, gaps = good.map(([t], i) => t - (i ? good[i - 1][0] : 0)).concat(total - (good[good.length - 1]?.[0] ?? 0)).sort((a, b) => b - a), pct = (k: number) => Math.round((k / total) * 100);
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  ttk.sort((a, b) => a - b);
  if (LOUD) console.log(`씨앗 ${seed} ${(total / 60).toFixed(1)}분 | 싸움 ${pct(n.fight)}% 걷기 ${pct(n.walk)}% 서 있기 ${pct(n.idle)}% | 처치 ${p.kills} 한 마리 ${ttk[ttk.length >> 1]?.toFixed(1)}초 (긴 쪽 ${ttk[Math.floor(ttk.length * 0.9)]?.toFixed(1)}초) | 맞음 ${n.hurt} 죽음 ${n.dead} 튕겨냄 ${n.parry} | 한칼 ${n.cut}번에 ${n.cutKills}마리 | 장비 ${n.gear} 희귀 이상 ${n.rare} | 사건 ${n.done} | Lv${p.level} 숙련 ${p.mastery} ${p.gold}G 팔면 ${w.loot.goods.reduce((s, g) => s + g.price, 0)}G 쇳조각 ${p.scrap}\n  빈 시간 ${gaps.slice(0, 5).map((g) => g.toFixed(0)).join(' ')}초 | ${good.map(([t, s]) => `${clock(t)} ${s}`).join(', ')}`);
  return { ...n, total, gaps, good, w };
}
const first = (w: World) => { const p = w.player; p.level = 5; p.stats.힘 = 25; p.mastery = 24; p.gold = 3400; p.own.push('이 빠진 장검', '이빨 자국 난 장검'); w.loot.wear('이빨 자국 난 장검'); };

describe('심심할 틈', () => {
  it('첫날, 이야기가 끝난 뒤 남은 시간', () => {
    for (const s of [1, 2, 3]) {
      const r = play(s, 1080 - 7.7 * 60, first);
      expect(r.gear).toBeGreaterThan(3); expect(r.gaps[0]).toBeLessThan(DULL);
    }
  }, 60_000);
  it('둘째 날 하루', () => {
    const r = play(4, 0, (w) => { first(w); w.player.level = 8; w.player.stats.힘 = 40; w.player.mastery = 170; w.clock.day = 2; w.field.done = 6; });
    expect(r.gear).toBeGreaterThan(8); expect(r.gaps[0]).toBeLessThan(DULL);
  }, 60_000);
});
