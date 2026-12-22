import { describe, expect, it } from 'vitest';
import { FARM, NESTS, STRIPS } from '../src/content/borimok';
import { ITEMS } from '../src/content/items';
import { LINDE_START } from '../src/content/linde';
import { fromCode, pack, toCode, unpack, type Save } from '../src/core/save';
import { SESSION } from '../src/sim/clock';
import { A_DAY, STROKES } from '../src/sim/farm';
import { dateOf, Life } from '../src/sim/life';
import type { SimEvent } from '../src/sim/events';
import type { Speech } from '../src/sim/speech';
import { NO_INPUT, World } from '../src/sim/world';
import { DT, foe, press, put, quiet, run, tiles } from './helper';

const STAY = { exchange: 0, pay: 0, job: false };
const said = (w: World, id: string) => { const n = w.npcs.find((o) => o.def.id === id)!, s = w.talk(n); return { s, end: () => w.endTalk(n) }; };
const pick = (s: Speech, label: string) => s.choices!.find((c) => c.label.startsWith(label))!.pick();
const texts = (w: World) => w.events.flatMap((e) => (e.t === 'message' ? [e.text] : []));

/** 농가에서 일을 받고, 박자에 맞춰 (또는 아무렇게나) 한 이랑을 간다. 걸린 시간을 돌려준다 */
function accept(w: World) { const { s, end } = said(w, 'farmer'); if (s.choices?.some((c) => c.label === '밭을 간다')) pick(s, '밭을 간다'); end(); }
function strip(w: World, how: 'beat' | 'hold' | 'spam', log?: SimEvent[]) {
  const f = w.farm, open = f.strips.findIndex((s, i) => s.done < STROKES && !s.crop && (f.mine || i >= f.plot));
  if (open < 0) return 0;
  const at = { i: open, dir: f.strips[open].done ? f.strips[open].dir : 1 as const }, [x, y] = f.stand(at);
  put(w, x, y);
  const spot = f.spot(x, y);
  if (!spot) return 0;
  w.work.start(spot);
  let t = 0;
  while (f.at && t < 60) {
    const hit = how === 'spam' ? Math.round(t / DT) % 6 === 0 : how === 'beat' && f.t >= f.beat;
    w.step(DT, press({ attackHit: hit, attack: how === 'hold' })); t += DT;
    if (w.player.state === 'talk') w.endTalk(w.npcs.find((n) => n.talking));
    log?.push(...w.events);
    for (const e of w.events) if (e.t === 'speech' && e.npc) { const { end } = said(w, e.npc); end(); }
    w.events = [];
  }
  return t;
}

describe('보리목 지도', () => {
  const w = quiet(), ok = w.map.reach(...LINDE_START, 0.3);
  it('린데에서 걸어서 몬스터 자리, 농가, 망친 밭까지 간다', () => {
    const spots: [string, number, number][] = NESTS.filter((n) => !n.posts).map((n) => [n.kind, n.area.x + n.area.w / 2, n.area.y + n.area.h / 2]);
    for (const n of NESTS) n.posts?.forEach(([x, y]) => spots.push(['허수아비 자리', x, y]));
    spots.push(['농가', 63.4, 60.7], ['부모님 밭', 56, 70], ['서쪽 풍차', 10.5, 66.4], ['동쪽 끝', 96, 60]);
    expect(spots.filter(([, x, y]) => !ok(x, y))).toEqual([]);
  });
  it('개울은 돌다리 두 곳으로만 건넌다', () => {
    // 돌다리 두 곳을 막으면 남쪽에 못 간다
    const shut = quiet();
    for (const [x, y] of [[35, 94], [65, 90]]) shut.map.solids.push({ x, y, w: 4, h: 5 });
    const g = (shut.map as unknown as { grid: Map<number, unknown[]> }).grid;
    for (const [x, y] of [[35, 94], [65, 90]]) for (let by = Math.floor((y - 1) / 4); by <= Math.floor((y + 6) / 4); by++) for (let bx = Math.floor((x - 1) / 4); bx <= Math.floor((x + 5) / 4); bx++) { const k = by * 1000 + bx; g.set(k, [...(g.get(k) ?? []), { x, y, w: 4, h: 5 }]); }
    const far = shut.map.reach(...LINDE_START, 0.3);
    expect(far(30.5, 80)).toBe(true); expect(far(53, 109)).toBe(false); expect(ok(53, 109)).toBe(true);
  });
  it('린데 성벽 너머 동쪽과 숲 바깥으로는 못 나간다', () => {
    expect(ok(75, 20)).toBe(false); expect(ok(0.4, 80)).toBe(false); expect(ok(50, 119)).toBe(false);
  });
  it('백 이랑이 전부 갈 수 있는 땅이고 양쪽 끝에 설 수 있다', () => {
    expect(STRIPS.length).toBe(100);
    const bad = STRIPS.filter((s) => { for (let k = 0; k < 6; k++) if (!w.map.isLoose(s.x + k + 0.5, s.y + 0.5)) return true; return !ok(s.x - 0.6, s.y + 0.66) || !ok(s.x + 6.6, s.y + 0.66) || s.x < FARM.x || s.x + 6 > FARM.x + FARM.w; });
    expect(bad).toEqual([]);
  });
  it('구역을 넘으면 이름이 한 번 뜬다', () => {
    const q = quiet(); put(q, 30.5, 43);
    run(q, 1.5, press({ y: 1 }));
    expect(q.events.filter((e) => e.t === 'region')).toEqual([{ t: 'region', name: '보리목 들녘' }]);
  });
});

describe('보리목 몬스터 (13장)', () => {
  it('밭쥐는 숨어 있다가 가까이 가면 튀어나온다', () => {
    const w = quiet(); put(w, 30, 74);
    const e = foe(w, 'field_rat', 20, 74, 3);
    run(w, 1); expect(e.state).toBe('hidden'); expect(e.solid).toBe(false);
    put(w, 22, 74); run(w, 0.1); expect(e.state).toBe('emerge');
    run(w, 0.5); expect(e.angry).toBe(true); expect(e.solid).toBe(true);
  });
  it('들개는 하나를 건드리면 무리가 다 온다', () => {
    const w = quiet(); put(w, 20, 95);
    const a = foe(w, 'stray_dog', 26, 95, 5), b = foe(w, 'stray_dog', 31, 95, 5);
    run(w, 0.3); expect([a.angry, b.angry]).toEqual([true, true]);
  });
  it('허수아비 도깨비는 밤에만 움직인다', () => {
    const w = new World(tiles, 5), posts = () => w.enemies.filter((e) => e.type === 'scarecrow');
    put(w, 20.5, 79); w.enemies = posts();
    run(w, 20); expect(posts().every((e) => e.state === 'post')).toBe(true);
    w.clock.t = 721; let woke = 0;
    run(w, 20, () => { woke = Math.max(woke, posts().filter((e) => e.angry).length); return NO_INPUT; }); expect(woke).toBeGreaterThan(0);
  });
  it('던진 불은 맞으면 아프고 구르면 지나간다', () => {
    const at = (roll: boolean) => {
      const w = quiet(3); put(w, 30, 55);
      w.shots.push({ x: 26, y: 55, px: 26, py: 55, aim: 0, speed: 7, t: 0, life: 2, damage: 22, level: 7 });
      for (let i = 0; i < 60; i++) w.step(DT, press({ y: roll ? 1 : 0, rollHit: roll && w.shots.length > 0 && w.shots[0].x > 28.9 && w.player.state === 'move' }));
      return w.maxHp - w.player.hp;
    };
    expect(at(false)).toBeGreaterThan(10); expect(at(true)).toBe(0);
  });
  it('멧돼지는 세 번 돌진하고 땅에 박힌다. 만묘농이 간 땅이면 더 오래', () => {
    const stuck = (soil: boolean) => {
      const w = quiet(7), p = w.player; put(w, 53, 109); p.stats.체력 = 400; w.heal();
      if (soil) { p.job = '만묘농'; for (let y = 45; y < 119; y++) for (let x = 0; x < 100; x++) w.farm.patch.add(y * 100 + x); }
      const e = foe(w, 'black_boar', 47, 109, 10); e.to('chase'); e.cool = 0;
      let charges = 0, last = '', t = 0;
      for (let i = 0; i < 60 * 30; i++) {
        w.step(DT, NO_INPUT); w.events = [];
        if (e.state === 'strike' && last !== 'strike' && e.act.lunge > 5) charges++;
        if (e.state === 'strike' && e.act.lunge < 5) charges = 0;
        if (e.state === 'stuck') t += DT; else if (t) break;
        last = e.state;
      }
      return [charges, Math.round(t)];
    };
    expect(stuck(false)).toEqual([3, 2]); expect(stuck(true)).toEqual([3, 4]);
  });
  it('죽으면 골드를 떨구고 시간이 지나면 새로 나온다', () => {
    const w = new World(tiles, 2), before = w.enemies.length; put(w, 18, 53);
    const e = w.enemies.find((o) => o.type === 'horned_rabbit')!; put(w, e.x - 1, e.y); w.player.face = 3; e.hp = 1;
    w.player.safe = 99;
    run(w, 1, (i) => press({ attackHit: i === 0 })); expect(w.player.gold).toBeGreaterThan(20);
    put(w, 60, 60); run(w, 30); expect(w.enemies.filter((o) => o.alive).length).toBe(before);
  });
});

describe('밭 갈기와 만묘농 (8-4)', () => {
  it('일을 받아야 갈 수 있고 하루 열 이랑에서 끊긴다', () => {
    const w = quiet();
    expect(w.farm.spot(61.4, 62.66)).toBeUndefined();
    accept(w); expect(w.farm.quest).toBe(true);
    for (let i = 0; i < A_DAY; i++) expect(strip(w, 'hold')).toBeGreaterThan(5);
    expect([w.farm.total, w.farm.today, w.player.gold]).toEqual([10, 10, 30]);
    expect(w.player.titles).toContain('괭이질 입문');
    expect(strip(w, 'hold')).toBe(0);
    const { s } = said(w, 'farmer'); expect(s.lines[0]).toBe('오늘은 됐네. 내일 또 오게.');
  });
  it('첫 이랑은 15초쯤, 박자를 맞추면 빨라지고, 마구 누르면 오히려 느리다', () => {
    const w = quiet(); accept(w); w.farm.taught = true;
    const slow = strip(w, 'hold'); w.farm.beat = 9;
    const beat = strip(w, 'beat'); w.farm.beat = 9;
    const spam = strip(w, 'spam'); w.farm.beat = 9; w.farm.total = 99;
    const w2 = quiet(); w2.farm.taught = true; w2.farm.mine = true; w2.farm.total = 100;
    strip(w2, 'beat'); const best = strip(w2, 'beat');
    console.log(`한 이랑: 누르고만 있기 ${slow.toFixed(1)}초, 박자 ${beat.toFixed(1)}초, 마구 누르기 ${spam.toFixed(1)}초, 백 이랑 뒤 ${best.toFixed(1)}초`);
    expect(slow).toBeGreaterThan(13.5); expect(slow).toBeLessThan(17.5);
    expect(beat).toBeLessThan(slow * 0.8); expect(spam).toBeGreaterThan(beat);
    expect(best).toBeGreaterThan(5.5); expect(best).toBeLessThan(7);
  });
  it('첫날 어머니가 와서 가르쳐 준 다음부터 박자가 세어진다', () => {
    const w = quiet(), log: SimEvent[] = []; accept(w);
    strip(w, 'beat', log);
    expect(log.some((e) => e.t === 'bark' && e.text === '학생, 괭이질 그래 하면 허리 나간다')).toBe(true);
    expect(log.some((e) => e.t === 'speech' && e.npc === 'sesame')).toBe(true);
    expect(w.farm.taught).toBe(true); expect(w.farm.good).toBeGreaterThan(0);
  });
  it('갈다 만 이랑은 멈춘 데서 이어진다', () => {
    const w = quiet(); accept(w); w.farm.taught = true;
    put(w, 68.6, 62.66); w.work.start(w.farm.spot(68.6, 62.66)!);
    run(w, 4, press({ attack: true })); w.work.stop();
    const s = w.farm.strips[0], n = s.done;
    expect(n).toBeGreaterThan(1); expect(s.dir).toBe(-1);
    expect(w.farm.level(67, 62)).toBe(3); expect(w.farm.level(62, 62)).toBe(0);
    expect(w.farm.spot(...w.farm.stand({ i: 0, dir: -1 }))).toEqual({ i: 0, dir: -1 });
  });
  it('백 이랑은 아무리 빨라도 접속 열 번이고, 그제야 히든이 열린다', () => {
    const w = quiet(8); w.farm.taught = true;
    let time = 0;
    const log: SimEvent[] = [];
    for (let day = 1; day <= 10; day++) {
      expect(w.player.job).toBe('무직'); expect(w.work.waiting).toBe(false);
      accept(w);
      for (let i = 0; i < 12; i++) time += strip(w, 'beat', log);
      expect(w.farm.total).toBe(day * 10);
      if (day < 10) { w.endDay(); w.nextDay(STAY); w.events = []; }
    }
    console.log(`백 이랑: 접속 10번, 괭이질만 ${(time / 60).toFixed(1)}분, 인내 ${w.player.hidden.인내}`);
    expect(w.farm.strips.every((s) => s.done === STROKES)).toBe(true);
    run(w, 3); const e = w.events.find((v) => v.t === 'speech') as { speech: Speech };
    expect(e.speech.system).toBe(true);
    w.events = []; pick(e.speech, '전직한다');
    expect([w.player.job, w.farm.mine, w.life.hiddenDay]).toEqual(['만묘농', true, 10]);
    expect(texts(w)).toContain('[히든 클래스 「만묘농」으로 전직했습니다.]');
    expect(w.events.find((v) => v.t === 'notice')).toEqual({ t: 'notice', text: '[월드 공지] 최초의 히든 클래스 플레이어가 탄생했습니다.', after: '[드디어.]' });
    // 전직하면 무직 상한이 풀린다
    w.player.level = 20; w.gainExp(1e6); expect(w.player.level).toBeGreaterThan(20);
    // 다음 날부터는 하루 상한이 없다
    w.endDay(); w.nextDay(STAY); w.events = [];
    for (let i = 0; i < 15; i++) expect(strip(w, 'beat')).toBeGreaterThan(0);
    expect(w.farm.total).toBe(115);
  });
  it('나중에 정한다고 하면 농가 주인이 다시 물어본다', () => {
    const w = quiet(); w.farm.total = 100; w.farm.strips.forEach((s) => { s.done = STROKES; });
    pick(w.work.offer(), '나중에'); expect(w.player.job).toBe('무직');
    const { s } = said(w, 'farmer'); pick(s, '전직한다'); expect(w.player.job).toBe('만묘농');
  });
  it('경작지 위에서는 15% 세고 10% 덜 아프다. 무직에게는 그냥 흙이다', () => {
    const hit = (job: '무직' | '만묘농') => {
      const w = quiet(6); put(w, 63, 63.6); w.player.job = job; w.player.face = 3; w.farm.strips[1].done = STROKES;
      const e = foe(w, 'stray_dog', 64.1, 63.6, 5); e.to('rest', 99);
      run(w, 0.3, (i) => press({ attackHit: i === 0 })); const deal = e.maxHp - e.hp;
      w.enemies = []; put(w, 63, 63.6); w.player.state = 'move'; w.strikePlayer({ damage: 100, level: 1, aim: 0 }, () => true);
      return [deal, w.maxHp - w.player.hp];
    };
    const [a, b] = hit('무직'), [c, d] = hit('만묘농');
    expect(c / a).toBeGreaterThan(1.05); expect(c / a).toBeLessThan(1.3); expect(d / b).toBeCloseTo(0.9, 1);
  });
  it('밭갈이는 발밑 3×3 을 갈고 20초 쉰다. 돌길은 못 간다', () => {
    const w = quiet(); w.player.job = '만묘농';
    put(w, 30.5, 25); expect(w.work.till()).toBe(false);
    const [fx, fy] = Array.from({ length: 900 }, (_, i) => [34 + (i % 30), 46 + Math.floor(i / 30)]).find(([x, y]) => [0, 1, 2, 3, 4, 5, 6, 7, 8].every((k) => w.map.isLoose(x + (k % 3) - 0.5, y + Math.floor(k / 3) - 0.5)))!;
    put(w, fx + 0.5, fy + 0.5); expect(w.work.till()).toBe(true); expect(w.farm.patch.size).toBe(9); expect(w.isTilled(fx, fy)).toBe(true);
    run(w, 1); expect(w.work.till()).toBe(false); run(w, 20); expect(w.work.till()).toBe(true);
    w.endDay(); w.nextDay(STAY); expect(w.isTilled(fx, fy)).toBe(false);
  });
  it('작물을 심고 날이 지나면 거둔다. 먹으면 효과가 걸린다', () => {
    const w = quiet(), p = w.player; p.job = '만묘농'; w.farm.mine = true; p.gold = 100;
    w.farm.strips[3].done = STROKES; put(w, 64, 65.6);
    expect(w.farm.bed(p.x, p.y, 1)).toEqual({ i: 3, ripe: false });
    pick(w.work.sow(3), '보리'); expect(p.gold).toBe(85); expect(w.farm.bed(p.x, p.y, 1)).toBeUndefined();
    w.endDay(); w.nextDay(STAY); expect(w.farm.bed(p.x, p.y, 2)).toEqual({ i: 3, ripe: true });
    w.work.reap(3); expect(p.bag).toEqual({ '볶은 보리': 3 });
    const top = w.maxHp; w.eat('볶은 보리'); expect(w.maxHp).toBe(Math.round(top * 1.15)); expect(p.bag['볶은 보리']).toBe(2);
    run(w, 181); expect(w.maxHp).toBe(top);
  });
  it('천 이랑에 영웅, 만 이랑에 전설. 시스템이 한 번 되묻는다', () => {
    const w = quiet(); w.player.job = '만묘농'; w.farm.mine = true; w.farm.taught = true; w.farm.total = 999;
    const log: SimEvent[] = []; strip(w, 'beat', log); expect(w.player.grade).toBe(1);
    w.farm.total = 9999; log.length = 0; strip(w, 'beat', log);
    const lines = log.flatMap((e) => (e.t === 'message' ? [e.text] : []));
    expect(lines.slice(lines.indexOf('[밭을 1만 이랑 갈았습니다.]')).slice(0, 2)).toEqual(['[밭을 1만 이랑 갈았습니다.]', '[……정말로요?]']);
  });
  it('같은 일을 90초 이어 가면 인내가 열린다', () => {
    const w = quiet(); accept(w); w.farm.taught = true;
    let t = 0; while (w.player.hidden.인내 === undefined && t < 200) t += strip(w, 'hold');
    expect(t).toBeGreaterThan(89); expect(t).toBeLessThan(110);
  });
});

describe('하루의 끝과 돈 (1-3, 1-4, 14장)', () => {
  it('접속 시간이 다 되면 멈추고, 다음 날은 새벽부터 제자리에서', () => {
    const w = new World(tiles, 3); put(w, 30.5, 30); w.clock.t = SESSION - 1;
    run(w, 3); expect(w.over).toBe(true); expect(w.events.filter((e) => e.t === 'dayOver').length).toBe(1);
    const t = w.clock.t; run(w, 2); expect(w.clock.t).toBe(t);
    w.nextDay(STAY); expect([w.clock.day, w.clock.t, w.over]).toEqual([2, 0, false]);
    expect(w.enemies.length).toBeGreaterThan(40);
  });
  it('아버지는 아홉 시 전에 나가고 다음 날 다시 있다', () => {
    const w = quiet(), dad = w.npcs.find((n) => n.def.id === 'corn')!; put(w, 54, 70); w.clock.t = 1050;
    run(w, 12); expect(dad.gone).toBe(true); expect(w.events.some((e) => e.t === 'bark' && e.text.includes('아들 전화'))).toBe(true);
    w.endDay(); w.nextDay(STAY); expect(dad.gone).toBe(false);
  });
  it('생활비, 알바, 월세, 환전이 장부대로 움직인다', () => {
    const l = new Life(4), r = l.close(1);
    expect([r.before, l.won, l.owed]).toEqual([74_000, 63_000, 960_000]);
    expect(l.close(1)).toBe(r); expect(l.won).toBe(63_000);
    const sold = l.leave(5000, { exchange: 0.5, pay: 10_000, job: true });
    expect(sold).toBe(2500); expect(l.owed).toBe(950_000);
    expect(l.won).toBe(53_000 + Math.floor(2.5 * l.rate(1) * 0.88));
    const won = l.won; l.close(2); expect(l.won).toBe(won + 60_000 - 11_000);
    const m = new Life(1); m.close(25); expect(m.owed).toBe(960_000 + 480_000);
    m.won = -5000; m.leave(0, { exchange: 0, pay: 99_999, job: false }); expect([m.won, m.paid]).toEqual([-5000, 0]);
    expect([dateOf(31), dateOf(32)]).toEqual([{ m: 3, d: 31 }, { m: 4, d: 1 }]);
    expect([l.untilRent(1), l.untilRent(25), l.untilRent(26)]).toEqual([24, 0, 30]);
  });
  it('시세는 2,800원의 ±40% 안에서 날마다 조금씩 움직인다', () => {
    let lo = 9999, hi = 0, jump = 0;
    for (let seed = 1; seed < 60; seed++) { const l = new Life(seed); for (let d = 1; d <= 30; d++) { const r = l.rate(d); lo = Math.min(lo, r); hi = Math.max(hi, r); if (d > 1) jump = Math.max(jump, Math.abs(r - l.rate(d - 1))); } }
    console.log(`시세 ${lo}~${hi}원, 하루에 가장 크게 뛴 폭 ${jump}원`);
    expect(lo).toBeGreaterThanOrEqual(1680); expect(hi).toBeLessThanOrEqual(3920); expect(hi - lo).toBeGreaterThan(1200);
  });
  it('죽으면 가방의 10~20% 가 사라지고 정산에 찍힌다', () => {
    const w = quiet(5); w.player.bag = { '토끼 뿔': 20, '들개 가죽': 20 }; w.player.hp = 1;
    w.strikePlayer({ damage: 50, level: 1, aim: 0 }, () => true); run(w, 4);
    const left = Object.values(w.player.bag).reduce((a, b) => a + b, 0);
    expect(40 - left).toBeGreaterThanOrEqual(4); expect(40 - left).toBeLessThanOrEqual(8);
    expect(w.life.today.lost).toBe(20 * ITEMS['토끼 뿔'].price + 20 * ITEMS['들개 가죽'].price - w.bagWorth());
  });
  it('전투 중에는 나갈 수 없다', () => {
    const w = quiet(); foe(w, 'horned_rabbit', w.player.x + 2, w.player.y, 3).to('chase');
    expect(w.logout()).toBe(false); w.enemies = []; expect(w.logout()).toBe(true); expect(w.over).toBe(true);
  });
});

describe('저장', () => {
  const rich = () => {
    const w = quiet(9), p = w.player; accept(w); w.farm.taught = true; strip(w, 'beat'); put(w, 68.6, 63.66); w.work.start(w.farm.spot(68.6, 63.66)!); run(w, 3, press({ attack: true })); w.work.stop();
    p.gold = 321; p.bag = { '토끼 뿔': 2 }; p.hidden = { 인내: 3 }; w.life.won = 12_345; put(w, 70.25, 60.5); w.events = [];
    return w;
  };
  it('불러오면 그대로다', () => {
    const a = rich(), b = quiet(1); unpack(b, JSON.parse(JSON.stringify(pack(a))));
    expect(pack(b)).toEqual(pack(a));
  });
  it('정산 화면에서 껐으면 정산부터 다시', () => {
    const a = rich(); a.endDay(); const b = quiet(1); unpack(b, JSON.parse(JSON.stringify(pack(a))));
    expect(b.over).toBe(true); expect(b.life.report).toEqual(a.life.report);
    b.endDay(); expect(b.life.won).toBe(a.life.won);
  });
  it('린데만 있던 판의 저장도 이어진다', () => {
    const old = { v: 1, name: '옛사람', look: 'hero_b', level: 4, exp: 20, points: 3, stats: { 힘: 9, 민첩: 5, 체력: 6, 지능: 5, 행운: 5 }, hp: 100, x: 41, y: 38, dummyHits: 1234, kills: 40, dodges: 9, hurtSum: 300, grown: {}, titles: ['허수아비의 단짝'], shownTitle: '허수아비의 단짝', day: 2, t: 300, people: { bram: { times: 3, tags: ['인사함'] } } };
    const w = quiet(); unpack(w, old as unknown as Save);
    expect([w.player.level, w.player.dummyHits, w.player.gold, w.player.job, w.life.won, w.farm.total, w.clock.day]).toEqual([4, 1234, 0, '무직', 74_000, 0, 2]);
    expect(pack(w).v).toBe(2);
  });
  it('백업 코드로 되살아나고, 한 글자라도 틀리면 안 받는다', async () => {
    const s = pack(rich()), code = await toCode(s);
    console.log(`백업 코드 ${code.length}자`);
    expect(await fromCode(`  ${code.slice(0, 50)}\n${code.slice(50)} `)).toEqual(JSON.parse(JSON.stringify(s)));
    expect(await fromCode(code.slice(0, 30) + (code[30] === 'A' ? 'B' : 'A') + code.slice(31))).toBeUndefined();
    expect(await fromCode('아무 말')).toBeUndefined();
  });
});

describe('길이 막힌 추격', () => {
  it('개울 건너에서 못 오는 들개는 포기하고, 그러면 HP가 다시 찬다', () => {
    const w = quiet(3), p = w.player;
    p.level = 7; w.heal(); put(w, 27.2, 98.1);
    const dogs = [27.2, 27.8, 28.5].map((x) => foe(w, 'stray_dog', x, 101, 6));
    p.hp = 60; w.step(DT, NO_INPUT);
    expect(w.map.blocked(27.5, 99.6, 0.3)).toBe(true);
    for (const d of dogs) d.to('chase');
    run(w, 1); expect(w.inCombat).toBe(true);
    run(w, 9); expect(w.inCombat).toBe(false);
    const hp = p.hp; run(w, 3); expect(p.hp).toBeGreaterThan(hp);
  });
  it('트인 데서 달아나는 사람은 끝까지 쫓아온다', () => {
    const w = quiet(4), p = w.player;
    put(w, 20, 53); const d = foe(w, 'stray_dog', 17, 53, 6); d.to('chase'); d.cool = 9;
    let gave = false;
    run(w, 2.2, () => { gave ||= d.state === 'return'; return press({ x: 0.9 }); });
    expect(gave).toBe(false); expect(p.x).toBeGreaterThan(25); expect(d.x).toBeGreaterThan(21);
  });
});
