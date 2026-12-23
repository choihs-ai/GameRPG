import { angleGap, clamp, dirOf, dist, DIR_X, DIR_Y, lerp } from '../core/math';
import type { Enemy } from './enemy';
import { PLAYER_R } from './player';
import type { Input, World } from './world';

/** 뽑기 전의 숨, 지나가는 시간, 지나간 뒤의 정적, 그 뒤에 하나씩 터지는 사이와 다 터지는 데 걸리는 시간. 길이와 반너비는 타일 */
export const CUT = { draw: 0.34, dash: 0.1, hush: 0.44, beat: 0.07, burst: 0.5, length: 6.5, half: 1.25, mult: 9 };
export const FULL = 100;

/**
 * 「한칼」. 싸우면서 모인 기세를 한 번에 쓴다. 세상이 멎고, 앞을 가로질러 가고, 조용해졌다가, 지나온 자리에 있던 것이 한꺼번에 베인다.
 * 무초검은 스킬을 못 배우니 이것도 기본 공격이다 (8-1)
 */
export class Cut {
  on?: { t: number; aim: number; from: [number, number]; to: [number, number]; marks: Enemy[]; /** 터지기 시작했으면 몇 번째까지 터졌는지 */ next?: number; felled: number };
  /** 여태 쓴 횟수 */
  used = 0;
  constructor(private w: World) {}

  get ready() { return this.w.player.rank > 0 && this.w.player.fury >= FULL; }

  gain(n: number) {
    const { w } = this, p = w.player, was = p.fury;
    if (!p.rank || this.on) return;
    p.fury = Math.max(was, Math.min(w.story.brim, was + n * (1 + w.loot.perk('fury'))));
    if (was < FULL && p.fury >= FULL) { w.emit({ t: 'ready', x: p.x, y: p.y }); w.sound('draw', p.x, p.y, 1.2); }
  }
  /** 싸움에서 오래 떨어지면 식는다. 다 찬 것은 식지 않는다 */
  cool(dt: number) { const p = this.w.player; if (p.calm > 8 && p.fury < FULL) p.fury = Math.max(0, p.fury - 2.5 * dt); }

  start(input: Input) {
    const { w } = this, p = w.player;
    if (!this.ready || this.on || (p.state !== 'move' && p.state !== 'attack' && p.state !== 'charge' && p.state !== 'release')) return false;
    const { mark } = w.story, aim = mark?.alive ? Math.atan2(mark.y - p.y, mark.x - p.x) : this.pick(input), to = this.end(aim);
    p.fury = 0; p.aim = aim; p.face = dirOf(Math.cos(aim), Math.sin(aim), p.face);
    p.counter = false; p.struck = true; p.wantAttack = p.wantRoll = 0; p.kx = p.ky = p.flinch = 0;
    w.enter('cut'); p.combo = 9;
    // 멎은 동안 화면이 떨리지 않게 모두를 지금 자리에 붙인다
    for (const e of w.enemies) { e.px = e.x; e.py = e.y; }
    this.on = { t: 0, aim, from: [p.x, p.y], to, marks: [], felled: 0 };
    this.used++;
    w.emit({ t: 'cut', what: 'draw', from: [p.x, p.y], to, angle: aim });
    w.sound('draw', p.x, p.y, 2);
    return true;
  }
  /** 한 걸음. 끝날 때까지 다른 것은 아무것도 안 움직인다 */
  step(dt: number) {
    const { w, on } = this, p = w.player;
    if (!on) return false;
    const was = on.t, go = CUT.draw, there = go + CUT.dash, end = there + CUT.hush;
    on.t += dt; p.t += dt; p.px = p.x; p.py = p.y;
    const k = clamp((on.t - go) / CUT.dash, 0, 1);
    p.x = lerp(on.from[0], on.to[0], k); p.y = lerp(on.from[1], on.to[1], k);
    if (was < go && on.t >= go) { w.sound('swing_heavy', p.x, p.y, 1.8); w.emit({ t: 'dust', x: on.from[0], y: on.from[1], angle: on.aim + Math.PI, count: 9 }); }
    if (was < there && on.t >= there) {
      const along = (e: Enemy) => (e.x - on.from[0]) * Math.cos(on.aim) + (e.y - on.from[1]) * Math.sin(on.aim);
      on.marks = w.enemies.filter((e) => e.solid && this.crosses(e, on.aim, on.from, dist(...on.from, ...on.to))).sort((a, b) => along(a) - along(b));
      w.emit({ t: 'cut', what: 'line', from: on.from, to: on.to, angle: on.aim });
    }
    if (on.t < end) return true;
    if (on.next === undefined) { on.next = 0; w.emit({ t: 'cut', what: 'burst', from: on.from, to: on.to, angle: on.aim }); }
    // 지나온 차례대로 하나씩 베인다. 멎어 있던 놈들은 다 베인 뒤에 함께 쓰러진다
    const beat = Math.min(CUT.beat, CUT.burst / Math.max(1, on.marks.length));
    while (on.next < on.marks.length && on.t >= end + on.next * beat) this.slice(on.marks[on.next++]);
    if (on.next < on.marks.length) return true;
    this.on = undefined; w.enter('move'); p.calm = 0; p.safe = Math.max(p.safe, 0.7);
    p.fury = w.loot.perk('keep');
    if (on.marks.length) this.fell(on.marks.length, on.felled);
    return true;
  }

  private slice(e: Enemy) {
    const { w, on } = this;
    if (!on || !e.alive) return;
    const { aim, from } = on, side = Math.sign(Math.sin(Math.atan2(e.y - from[1], e.x - from[0]) - aim)) || 1;
    const dmg = w.might(e, CUT.mult * (1 + w.loot.perk('cut')));
    w.wound(e, e === w.story.mark ? Math.max(e.hp, dmg) : dmg, { angle: aim + side * 0.9, push: 11, heavy: true, crit: true, how: 'cut' });
    w.emit({ t: 'shake', power: 2.5 });
    if (!e.alive) on.felled++;
  }
  private fell(hit: number, felled: number) {
    const { w } = this, p = w.player;
    w.freeze = Math.max(w.freeze, 0.1); w.slow = Math.max(w.slow, 0.35);
    w.emit({ t: 'shake', power: 4 + Math.min(2, hit * 0.4) });
    w.sound('hit_heavy', p.x, p.y, 1.5); w.sound('hurt', p.x, p.y, 0.7);
    if (felled > 1) w.emit({ t: 'word', x: p.x, y: p.y - 1.9, text: `${felled}마리 처치`, color: '#ffe27a', big: true });
  }

  /** 지나가는 길에 있는지 */
  private crosses(e: { x: number; y: number; radius: number }, aim: number, from: [number, number], length: number) {
    const dx = e.x - from[0], dy = e.y - from[1], along = dx * Math.cos(aim) + dy * Math.sin(aim), off = Math.abs(-dx * Math.sin(aim) + dy * Math.cos(aim));
    return along > -0.7 && along < length + 0.8 + e.radius && off < CUT.half + e.radius * 0.6;
  }
  /** 가장 많이 걸리는 쪽을 고른다. 큰 놈은 여럿으로 친다. 스틱을 밀고 있으면 그쪽 가까이에서만 고른다 */
  private pick(input: Input) {
    const { w } = this, p = w.player, steer = Math.hypot(input.x, input.y) > 0.2, base = steer ? Math.atan2(input.y, input.x) : Math.atan2(DIR_Y[p.face], DIR_X[p.face]);
    const foes = w.enemies.filter((e) => e.solid && dist(e.x, e.y, p.x, p.y) < CUT.length + 1);
    let best = base, score = 0;
    for (const t of foes) {
      const aim = Math.atan2(t.y - p.y, t.x - p.x), gap = angleGap(aim, base);
      if (steer && gap > 0.95) continue;
      let n = 0;
      for (const e of foes) if (this.crosses(e, aim, [p.x, p.y], CUT.length)) n += (e.crowned ? 7 : 1) * (1.4 - dist(e.x, e.y, p.x, p.y) / (CUT.length * 2.5));
      n -= gap * 0.25;
      if (n > score) { score = n; best = aim; }
    }
    return best;
  }
  /** 멈춰 설 자리. 벽 앞에서 서고, 다 지나쳤으면 더 안 간다 */
  private end(aim: number): [number, number] {
    const { w } = this, p = w.player, far = Math.max(0, ...w.enemies.filter((e) => e.solid && this.crosses(e, aim, [p.x, p.y], CUT.length)).map((e) => dist(e.x, e.y, p.x, p.y) + e.radius + 1));
    const want = far ? clamp(far, 3, CUT.length) : 4.5;
    let at: [number, number] = [p.x, p.y];
    for (let d = 0.2; d <= want; d += 0.2) { const q: [number, number] = [p.x + Math.cos(aim) * d, p.y + Math.sin(aim) * d]; if (w.map.blocked(...q, PLAYER_R)) break; at = q; }
    return at;
  }
}
