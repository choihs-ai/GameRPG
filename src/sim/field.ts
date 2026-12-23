import { CHASED, ENVY, PROUD, GOLD, HORDES, KING, NAMED } from '../content/field';
import { ENEMIES } from '../content/enemies';
import type { Grade } from '../content/gear';
import { RAT_NEST } from '../content/linde';
import { dist } from '../core/math';
import { Enemy } from './enemy';
import type { Npc } from './npc';
import type { Goal } from './story';
import type { World } from './world';

type What = 'named' | 'horde' | 'gold' | 'chased' | 'king';
/** 들판에서 벌어지는 일 하나 */
interface Affair {
  what: What; name: string; note: string; foes: Enemy[]; all: number;
  t: number; /** 아무도 안 오면 이만큼 뒤에 흩어진다 */ limit: number;
  /** 주인공이 와서 붙었는지 */
  met: boolean;
  /** 마지막으로 쓰러진 자리 */
  last: [number, number];
  user?: Npc; lines?: { cries: string[]; thanks: string[] };
}
/** 다음 일까지의 틈. 첫날 이야기가 끝나고 처음은 더 빠르다 */
const GAP: [number, number] = [45, 75], FIRST = 16;
const GATE: [number, number] = [30.5, 50];

/** 들판의 사건 (11-0). 돌아다니는 동안 심심할 틈이 없게 무언가가 자꾸 벌어진다. 끝에는 늘 전리품이 있다 */
export class Field {
  now?: Affair;
  wait = FIRST;
  /** 여태 끝낸 수 */
  done = 0;
  private deck: What[] = [];
  private last: string[] = [];
  private kingDay = 0;

  constructor(private w: World) {}

  /** 싸움판이 벌어졌는지. 음악이 이걸 따른다 */
  get hot() { const { now } = this; return !!now && now.met && now.what !== 'gold' && now.foes.some((e) => e.alive && e.angry); }
  newDay() { this.now = undefined; this.wait = FIRST + 10; }

  step(dt: number) {
    const { w, now } = this, p = w.player;
    if (w.story.stage !== 'after' || w.story.busy || w.over) return;
    if (!now) { if (w.rival.holds) return; if (p.state !== 'dead' && (this.wait -= dt) <= 0) this.start(); return; }
    now.t += dt;
    const live = now.foes.filter((e) => e.alive);
    if (!live.length) { this.finish(now); return; }
    const near = Math.min(...live.map((e) => dist(e.x, e.y, p.x, p.y)));
    if (!now.met && (near < 8 || live.some((e) => e.angry && near < 11))) this.meet(now);
    if (now.what === 'gold' && now.met && now.t > now.limit) { this.leave(now, live, `[${now.name}가 굴로 들어갔습니다.]`); return; }
    if (now.t > now.limit && near > 15 && !live.some((e) => e.angry)) this.leave(now, live, `[${now.name}${josa(now.name)} 사라졌습니다.]`);
  }

  // ---- 벌이기 ----

  private start() {
    const { w } = this, p = w.player, town = w.region === '린데';
    this.wait = 6; // 자리를 못 찾으면 조금 뒤에 다시 본다
    if (!town && w.rival.due) { const at = this.spot([p.x, p.y], [11, 17]); if (at) w.rival.block(at); return; }
    const late = w.clock.phase === '저녁' || w.night;
    if (late && p.level >= 6 && this.kingDay !== w.clock.day && w.clock.t < 1020 && (town || this.done > 1)) { this.kingDay = w.clock.day; this.king(); return; }
    if (!this.deck.length) { this.deck = this.done ? ['horde', 'gold', 'named', 'chased', 'named', 'horde'] : ['chased', 'horde', 'gold', 'named', 'horde']; for (let i = this.done ? this.deck.length - 1 : 0; i > 0; i--) { const j = Math.floor(w.rng.next() * (i + 1)); [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]]; } if (!this.done) this.deck.unshift('named'); }
    const what = this.deck[0], from: [number, number] = town ? GATE : [p.x, p.y], at = this.spot(from, town ? [3, 14] : what === 'chased' ? [13, 18] : [12, 21]);
    if (!at) return;
    this.deck.shift();
    if (what === 'named') this.named(at); else if (what === 'horde') this.horde(at); else if (what === 'gold') this.gold(at); else if (town) this.horde(at); else this.chased(at);
  }
  /** 걸어갈 수 있는 빈 땅 */
  spot(from: [number, number], [lo, hi]: [number, number]): [number, number] | undefined {
    const { w } = this, { map } = w;
    for (let i = 0; i < 40; i++) {
      const a = w.rng.next() * 6.283, d = w.rng.range(lo, hi), x = from[0] + Math.cos(a) * d, y = from[1] + Math.sin(a) * d;
      if (y < 48 || y > 115 || x < 2 || x > 97 || map.blocked(x, y, 1) || map.regionAt(x, y) !== '보리목 들녘' || dist(x, y, 53, 109) < 12) continue;
      const trail = map.path(...from, x, y);
      let long = 0, clear = true, [ax, ay] = from;
      for (const [bx, by] of trail) { const n = dist(ax, ay, bx, by); long += n; for (let k = 0.5; k < n; k += 0.5) if (map.blocked(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, 0.15)) clear = false; [ax, ay] = [bx, by]; }
      if (clear && long < hi * 1.7) return [x, y];
    }
  }
  private put(type: string, level: number, [x, y]: [number, number], spread: number, title = '', tint?: number) {
    const { w } = this;
    for (let i = 0; i < 20; i++) {
      const a = w.rng.next() * 6.283, d = spread * Math.sqrt(w.rng.next()), qx = x + Math.cos(a) * d, qy = y + Math.sin(a) * d;
      if (w.map.blocked(qx, qy, 0.5) && i < 19) continue;
      const e = w.add(type, level, qx, qy, title);
      e.pays = true; e.tint = tint; e.leash = 34; e.to('idle', 1 + w.rng.next());
      return e;
    }
    throw new Error('자리가 없다');
  }
  /** 주인공 언저리의 레벨. 그 몬스터의 가장 낮은 레벨보다는 높다 */
  private level(type: string, more = 0) { return Math.max(ENEMIES[type].level[0], this.w.player.level + more); }
  /** 최근에 안 나온 것 가운데 하나 */
  private fresh<T extends { name: string }>(all: T[]) { const left = all.filter((o) => !this.last.includes(o.name)), one = this.w.rng.pick(left.length ? left : all); this.last.push(one.name); if (this.last.length > 5) this.last.shift(); return one; }
  private open(a: Omit<Affair, 't' | 'met' | 'all' | 'last'>, say: string, chat?: [string, string][]) {
    const { w } = this;
    this.now = { ...a, t: 0, met: false, all: a.foes.length, last: [a.foes[0].x, a.foes[0].y] };
    w.message(say, 'warn'); w.sound('system', w.player.x, w.player.y);
    if (chat) w.story.chat(chat, 1.8, 2.5);
  }

  private named(at: [number, number]) {
    const { w } = this, { level } = w.player, one = this.fresh(NAMED.filter((n) => (!n.when || n.when(w)) && ENEMIES[n.type].level[0] <= level + 1));
    const e = this.put(one.type, this.level(one.type, 1), at, 0.5, one.name, one.tint);
    if (!this.done) w.loot.oath = '희귀';
    this.open({ what: 'named', name: one.name, note: one.note, foes: [e], limit: 80 }, `[정예 몬스터 「${one.name}」${josa(one.name)} 근처에 나타났습니다.]`, one.chat);
  }
  private horde(at: [number, number]) {
    const { w } = this, one = this.fresh(HORDES.filter((h) => h.level <= w.player.level + 1)), n = Math.floor(w.rng.range(one.n[0], one.n[1] + 1));
    const foes = Array.from({ length: n }, () => this.put(one.type, this.level(one.type, -1), at, 2.6));
    this.open({ what: 'horde', name: one.name, note: one.note, foes, limit: 80 }, `[${one.name}가 근처에 나타났습니다. ${n}마리입니다.]`, one.chat);
  }
  private gold(at: [number, number]) {
    const e = this.put('gold_rabbit', this.level('gold_rabbit'), at, 0.5);
    this.open({ what: 'gold', name: GOLD.name, note: GOLD.note, foes: [e], limit: 75 }, '[금뿔토끼가 근처에 나타났습니다.]', GOLD.chat);
  }
  private chased(at: [number, number]) {
    const { w } = this, p = w.player, one = this.fresh(CHASED.filter((c) => c.level <= p.level + 1).map((c) => ({ ...c, name: c.type }))), n = w.npcs.find((o) => o.def.id === 'u_run')!;
    if (n.gone || n.talking || dist(n.x, n.y, p.x, p.y) < 12) { this.horde(at); return; }
    const back = Math.atan2(at[1] - p.y, at[0] - p.x);
    [n.x, n.y] = at; n.px = n.x; n.py = n.y; n.hold = true;
    const foes = Array.from({ length: one.n }, () => this.put(one.type, this.level(one.type, -1), [at[0] + Math.cos(back) * 2.6, at[1] + Math.sin(back) * 2.6], 1.4));
    for (const e of foes) { e.homeX = p.x; e.homeY = p.y; e.to('chase'); e.cool = 1.5 + w.rng.next(); }
    w.story.send(n, p.x - Math.cos(back) * 1.6, p.y - Math.sin(back) * 1.6, 4.4);
    this.open({ what: 'chased', name: '쫓기는 이방인', note: '몬스터에게 쫓기고 있다', foes, limit: 60, user: n, lines: one }, '[몬스터에게 쫓기는 이방인이 있습니다.]');
    const cry = (i: number) => { if (this.now?.user === n && one.cries[i]) { w.emit({ t: 'bark', npc: n.def.id, text: one.cries[i] }); w.story.soon(2.6, () => cry(i + 1)); } };
    w.story.soon(0.4, () => cry(0));
  }
  private king() {
    const [mx, my] = RAT_NEST.mouth, e = this.put('rat_king', this.level('rat_king', 1), [mx, my + 1.6], 0.2);
    const foes = [e, ...Array.from({ length: 5 }, () => this.put('sewer_rat', this.level('sewer_rat', -2), [mx, my + 2.4], 2))];
    this.open({ what: 'king', name: KING.name, note: KING.note, foes, limit: 150 }, '[보스 「살찐 쥐왕」이 린데 북쪽 하수도에 나타났습니다.]', KING.chat);
  }

  // ---- 만나고 끝나기 ----

  private meet(a: Affair) {
    const { w } = this, [e] = a.foes;
    a.met = true;
    // 떼는 하나가 알아채면 다 온다
    if (a.what === 'horde') for (const o of a.foes) if (o.alive && !o.angry) { o.to('chase'); o.cool = w.rng.range(0.4, 2.4); }
    if (a.what === 'gold') { a.t = Math.max(a.t, a.limit - 42); return; }
    if (a.what !== 'named' && a.what !== 'king') return;
    w.emit({ t: 'card', small: a.what === 'king' ? `Lv.${e.level} 보스` : `Lv.${e.level} 정예 ${e.kind.name}`, big: e.name, note: a.note });
    w.sound(e.kind.sound.attack, e.x, e.y, 1.6);
  }
  private finish(a: Affair) {
    const { w } = this, p = w.player, [x, y] = a.last;
    this.now = undefined; this.done++; this.wait = w.rng.range(...GAP);
    if (a.what === 'horde') {
      w.message(`[${a.name}를 모두 처치했습니다.]`, 'gain');
      w.loot.prize(a.foes[0], 0.25, x, y);
      w.gainGold(Math.round(a.all * 10 * (1 + p.level * 0.08)), x, y, 'coins_many');
    } else if (a.what === 'chased' && a.user) {
      const n = a.user, { thanks } = a.lines!, back = () => { w.story.send(n, ...n.def.at, 2.6, () => w.story.release(n)); };
      w.story.send(n, ...w.story.beside(n), 3.6, () => {
        w.emit({ t: 'bark', npc: n.def.id, text: thanks[0] });
        w.story.soon(2.2, () => { w.emit({ t: 'bark', npc: n.def.id, text: thanks[1] }); w.loot.prize(a.foes[0], 0.25, n.x, n.y); });
        w.story.soon(6, back);
      });
    } else if (a.what === 'king') { w.emit({ t: 'sting', id: 'victory' }); w.message('[「살찐 쥐왕」을 쓰러뜨렸습니다.]', 'gain'); }
  }
  private leave(a: Affair, live: Enemy[], say: string) {
    const { w } = this;
    this.now = undefined; this.wait = w.rng.range(...GAP) * 0.6;
    for (const e of live) { w.emit({ t: 'dig', x: e.x, y: e.y, good: true }); w.emit({ t: 'dust', x: e.x, y: e.y, angle: -1.57, count: 6 }); }
    w.enemies = w.enemies.filter((e) => !live.includes(e));
    if (a.user) w.story.release(a.user);
    w.message(say);
  }
  killed(e: Enemy) { if (this.now?.foes.includes(e)) this.now.last = [e.x, e.y]; }

  /** 귀한 것이 나왔다. 온 채팅이 떠든다 */
  envy(id: string, grade: Grade) {
    if (grade !== '영웅' && grade !== '전설') return;
    const { w } = this;
    if (grade === '전설') { w.emit({ t: 'notice', text: `[월드 공지] 누군가 전설 장비 「${id}」을 획득했습니다.` }); w.emit({ t: 'sting', id: 'victory' }); }
    if (w.story.stage === 'after') w.story.chat(w.rng.pick(ENVY[grade]).map(([who, text]) => [who, text.replace('{n}', id)]), 1.7, 3);
  }

  /** 강화를 높이 올리면 모두가 안다 */
  boast(id: string, plus: number) {
    const { w } = this;
    w.emit({ t: 'notice', text: `[월드 공지] ${w.player.name} 님이 ${id} +${plus} 강화에 성공했습니다.` }); w.emit({ t: 'sting', id: 'victory' });
    if (w.story.stage === 'after') w.story.chat(w.rng.pick(PROUD).map(([who, text]) => [who, text.replace('{n}', `${id} +${plus}`)]), 1.7, 3);
  }

  // ---- 화면에 알리기 ----

  /** 가장 가까운 놈 */
  private get nearest() { const p = this.w.player; return this.now?.foes.filter((e) => e.alive).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y))[0]; }
  get goal(): Goal | undefined {
    const { now, nearest: e } = this, p = this.w.player;
    if (!now || !e) return;
    const at: [number, number] | undefined = dist(e.x, e.y, p.x, p.y) > 5 ? [e.x, e.y] : undefined, left = now.foes.filter((o) => o.alive).length;
    if (now.what === 'horde') return { text: `${now.name} ${now.all - left} / ${now.all}`, note: now.note, at, done: 1 - left / now.all, hot: true };
    if (now.what === 'chased') return { text: '쫓기는 이방인 구하기', note: `남은 ${e.kind.name} ${left}`, at, done: 1 - left / now.all, hot: true };
    if (now.what === 'gold') return { text: '금뿔토끼 잡기', note: now.met ? `${Math.max(0, Math.ceil(now.limit - now.t))}초 뒤에 굴로 들어간다` : now.note, at, hot: true };
    return { text: `「${now.name}」 처치`, note: now.note, at, hot: true };
  }
  /** 작은 지도에 찍을 자리 */
  get dots(): [number, number][] { return this.now ? this.now.foes.filter((e) => e.alive).map((e) => [e.x, e.y]) : []; }
}
/** 받침이 있으면 이, 없으면 가 */
export const josa = (word: string, a = '이', b = '가') => { const c = word.charCodeAt(word.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? a : b; };
