import { describe, expect, it } from 'vitest';
import { BOUT } from '../src/content/rival';
import { TITLE_BOAR } from '../src/content/titles';
import { dist } from '../src/core/math';
import { pack, unpack } from '../src/core/save';
import { World } from '../src/sim/world';
import { regular } from './bot';
import { DT, foe, labels, NO, put, Seat, tiles } from './helper';

/** 이야기가 끝난 뒤 들판에 선 사람 */
function field(level = 8, seed = 3) {
  const s = new Seat(new World(tiles, seed)), { w } = s, p = w.player;
  w.story.stage = 'after'; p.job = '무초검'; p.level = level; p.stats.힘 = 10 + level * 5; p.mastery = 200; p.gold = 1000; p.exp = 50;
  p.own.push('화염검', '누비 갑옷'); w.loot.wear('화염검'); w.loot.wear('누비 갑옷');
  w.clock.t = 400; w.field.done = 3; w.field.wait = 0.5; w.heal(); put(w, 30.5, 60);
  return s;
}
const npc = (w: World, id: string) => w.npcs.find((n) => n.def.id === id)!;
/** 길드가 자리를 막고, 쿠로 앞까지 간다 */
function meet(s: Seat) {
  const { w } = s;
  s.until('자리 막기', () => !!w.rival.turf, () => NO, 30);
  w.enemies = []; w.spawn = () => undefined;
  const k = npc(w, 'kuro'); s.walk(k.x, k.y + 2.4);
}
function win(s: Seat) { const { w } = s, b = w.rival.bout!; w.wound(b.foe, 1e6, { angle: 0, how: 'cut' }); s.until('결투 끝', () => !w.rival.busy, () => NO, 12); }

describe('카이제르 길드', () => {
  it('일이 두 번 지나가면 근처 사냥터를 막고, 다가가면 쿠로가 말을 건다', () => {
    const s = field(), { w } = s;
    s.pick = labels('다른 데로');
    s.until('자리 막기', () => !!w.rival.turf, () => NO, 30);
    const at = w.rival.turf!.at;
    expect(dist(...at, w.player.x, w.player.y)).toBeLessThan(18);
    expect(w.map.path(w.player.x, w.player.y, ...at).length).toBeGreaterThan(0);
    expect(w.story.goal?.text).toBe('길드가 막은 사냥터');
    meet(s); s.until('말 걸기', () => s.lines.some((l) => l.includes('카이제르 길드 자리')), () => NO, 5);
    // 그냥 간다고 하면 다시 안 붙잡는다. 멀어지면 자리를 걷고 며칠 뒤가 아니라 일이 몇 번 지나가면 다시 막는다
    expect([w.rival.turf!.quiet, w.rival.goal, w.rival.lost]).toEqual([true, undefined, 0]);
    put(w, 21, 52); if (dist(...at, 21, 52) < 26) put(w, 52, 82);
    s.until('자리 걷기', () => !w.rival.turf, () => NO, 5);
    expect([npc(w, 'kuro').gone, npc(w, 'u_run').gone, w.rival.due]).toEqual([true, false, false]);
    w.field.done += 3; expect(w.rival.due).toBe(true);
  });
  it('이기면 판돈을 받고 길드가 물러간다', () => {
    const s = field(), { w } = s;
    s.pick = labels('결투');
    meet(s); s.until('결투', () => !!w.rival.bout, () => NO, 6);
    expect([npc(w, 'kuro').gone, w.rival.bout!.foe.level, w.story.busy]).toEqual([true, 9, true]);
    win(s);
    expect(w.player.gold).toBe(1000 + BOUT.kuro.stake); expect(w.rival.beat.kuro).toBe(1); expect(w.rival.turf).toBeUndefined();
    s.until('물러가기', () => ['kuro', 'guild_a', 'guild_b'].every((id) => npc(w, id).gone), () => NO, 12);
    expect(w.enemies.some((e) => e.kind.weapon)).toBe(false);
  });
  it('져도 잃는 것이 없고 다시 할 수 있다', () => {
    const s = field(), { w } = s, p = w.player;
    s.pick = labels('결투');
    meet(s); s.until('결투', () => !!w.rival.bout, () => NO, 6);
    p.hp = 1; s.until('지기', () => w.rival.lost > 0, () => NO, 30);
    expect(p.state).toBe('down');
    s.until('일어나기', () => !w.rival.busy, () => NO, 8);
    expect([p.state, p.hp, p.gold, p.exp, w.rival.beat.kuro]).toEqual(['move', w.maxHp, 1000, 50, 0]);
    s.talk('kuro'); expect(w.rival.bout).toBeDefined(); expect(s.lines).toContain('또 하시게요? 저는 상관없어요.');
  });
  it('결투하는 동안 몬스터가 끼어들지 않고 접속 시간이 끝나지 않는다', () => {
    const s = field(), { w } = s, p = w.player;
    s.pick = labels('결투');
    meet(s); s.until('결투', () => !!w.rival.bout, () => NO, 6);
    const dog = foe(w, 'stray_dog', p.x + 1.5, p.y, 5); w.clock.t = 1079;
    for (let i = 0; i < 300; i++) { w.rival.bout!.foe.cool = 9; s.step(); }
    expect([dog.angry, w.over, p.hp === w.maxHp]).toEqual([false, false, true]);
  });
  it('겨누고 있을 때는 칼을 막고, 덤빈 직후와 한칼은 그대로 맞는다', () => {
    const s = field(), { w } = s;
    s.pick = labels('결투');
    meet(s); s.until('결투', () => !!w.rival.bout, () => NO, 6);
    const e = w.rival.bout!.foe, took = (how: 'blade' | 'cut') => { const was = e.hp; w.wound(e, 100, { angle: 0, how }); return was - e.hp; };
    expect(e.state).toBe('chase'); expect(took('blade')).toBe(30); expect(took('cut')).toBe(100);
    e.to('rest', 1); expect(took('blade')).toBe(100);
  });
  it('쿠로가 지면 카이제르가 찾아오고, 미루면 광장에서 기다린다', () => {
    const s = field(9), { w } = s;
    s.pick = labels('다음에'); w.rival.beat.kuro = 1; w.field.wait = 999; w.enemies = []; w.spawn = () => undefined;
    s.until('찾아오기', () => w.rival.met, () => NO, 160);
    expect(s.lines).toContain('쿠로 이기신 분이죠?');
    s.until('광장으로', () => npc(w, 'kaizer').y < 30 && !npc(w, 'kaizer').gone, () => NO, 15);
    expect(w.story.goal?.text).toBe('카이제르와 결투하기');
    put(w, 35.4, 24.4); s.pick = labels('좋아요'); s.talk('kaizer');
    expect(w.rival.bout?.who).toBe('kaizer'); win(s);
    expect([w.rival.beat.kaizer, w.player.gold]).toEqual([1, 1000 + BOUT.kaizer.stake]);
    expect(s.lines.some((l) => l.includes('멧돼지는 저희 길드가 먼저'))).toBe(true);
  });
  it('저녁이면 멧돼지에게 갔다가 지고, 누워 있는 길드원이 요령을 알려 준다', () => {
    const s = field(9), { w } = s;
    w.rival.beat.kuro = 1; w.clock.day = 2; w.clock.t = 700; w.field.wait = 999; put(w, 30.5, 24);
    s.until('레이드', () => w.rival.raids === 1, () => NO, 300);
    const k = npc(w, 'kuro'); expect([k.lie, k.gone, dist(k.x, k.y, 53, 109) < 6]).toEqual([true, false, true]);
    s.talk('kuro'); expect(s.lines.some((l) => l.includes('돌진을 세 번'))).toBe(true);
    const chat = s.log.flatMap((e) => (e.t === 'chat' ? [e.text] : [])); expect(chat.some((t) => t.includes('멧돼지 레이드'))).toBe(true);
    s.until('부활', () => !k.lie, () => NO, 220); expect(k.y).toBeLessThan(30);
    expect(w.player.titles).not.toContain(TITLE_BOAR);
  });
  it('멧돼지를 잡고 농가 주인에게 가면 현상금을 준다', () => {
    const s = field(12), { w } = s, b = foe(w, 'black_boar', 53, 109, 10);
    w.wound(b, 1e6, { angle: 0 }); s.step(); const had = w.player.gold;
    expect(w.story.goal?.text).toBe('농가 주인에게 알리기');
    s.talk('farmer'); expect(w.player.gold - had).toBe(5000);
    s.talk('farmer'); expect(w.player.gold - had).toBe(5000);
  });
  it('결투 도중에 저장하고 불러오면 결투만 없던 일이 된다', () => {
    const s = field(), { w } = s;
    s.pick = labels('결투');
    meet(s); s.until('결투', () => !!w.rival.bout, () => NO, 6);
    const w2 = new World(tiles, 9); unpack(w2, JSON.parse(JSON.stringify(pack(w))));
    expect([w2.rival.bout, w2.rival.beat.kuro, npc(w2, 'kuro').gone, w2.enemies.some((e) => e.kind.weapon)]).toEqual([undefined, 0, true, false]);
    w.rival.beat = { kuro: 1, kaizer: 2 }; w.rival.met = true;
    const w3 = new World(tiles, 9); unpack(w3, JSON.parse(JSON.stringify(pack(w))));
    expect([w3.rival.beat, npc(w3, 'kuro').gone, npc(w3, 'kaizer').gone, npc(w3, 'guild_a').gone]).toEqual([{ kuro: 1, kaizer: 2 }, false, false, true]);
  });
  it('덜 능숙해도 쿠로는 대체로 이기고 카이제르와는 아슬아슬하다', () => {
    const tally = (who: 'kuro' | 'kaizer', level: number) => {
      let won = 0, low = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const s = field(level, seed), { w } = s; w.enemies = []; w.spawn = () => undefined; w.field.wait = 999;
        const n = npc(w, who); n.gone = false; n.x = 30.5; n.y = 57; if (who === 'kaizer') { w.rival.met = true; w.rival.beat.kuro = 1; }
        s.pick = labels('결투', '좋아요'); s.talk(who);
        const bot = regular(w, [who], [[30.5, 60]], 0.45, 0.35); let t = 0, min = 1;
        while (w.rival.bout && !w.rival.bout.done && t < 150) { s.step(bot()); t += DT; min = Math.min(min, w.player.hp / w.maxHp); }
        won += w.rival.beat[who] ? 1 : 0; low += min / 6;
      }
      return { won, low };
    };
    const a = tally('kuro', 8), b = tally('kaizer', 10);
    expect(a.won).toBeGreaterThanOrEqual(5); expect(b.won).toBeGreaterThanOrEqual(2); expect(b.low).toBeLessThan(a.low);
  }, 20_000);
});

