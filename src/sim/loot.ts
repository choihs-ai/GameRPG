import { FORGE, FORGE_HEAT, FOUND, GEAR, MAX_PLUS, MELT, SLOTS, forged, gradeOf, type Grade, type Perks, type Slot } from '../content/gear';
import { clamp, dist, lerp } from '../core/math';
import type { Enemy } from './enemy';
import type { World } from './world';

/** 바닥에 떨어진 것. 튀어 올랐다가 내려앉고, 다가가면 딸려 온다 */
export interface Drop { id: string; n: number; x: number; y: number; px: number; py: number; from: [number, number]; to: [number, number]; t: number; pulled: boolean }
/** 쇳조각은 장비가 아니라 이 이름으로 떨어진다 */
export const SCRAP = '쇳조각';
/** 튀어 오르는 시간, 그 뒤 가만히 있는 시간, 딸려 오기 시작하는 거리 */
export const HOP = 0.45;
/** 여기부터는 강화에 성공하면 모두에게 알려진다 */
const SHOWN = 7;
const LIE = 0.75, PULL = 3.4;
const FALLS: Record<Slot, string> = { 무기: 'draw', 옷: 'roll', 장신구: 'coins' };

/** 전리품과 장비 (14장). 무엇이 떨어지고, 무엇을 끼고, 어떻게 세지는지 */
export class Loot {
  drops: Drop[] = [];
  /** 장비가 나온 뒤로 잡은 수와, 희귀한 것이 나온 뒤로 나온 장비 수. 클수록 잘 나온다 */
  dry = 0; plain = 0;
  /** 거래소에 이미 내다 판 수. 많이 풀린 물건은 값이 내린다 */
  glut: Record<string, number> = {};
  /** 다음에 나올 것은 적어도 이 등급이다 */
  oath?: Grade;
  /** 장비마다 지금 단계에서 실패한 수. 붙으면 지워진다 */
  heat: Record<string, number> = {};
  private told = false;

  constructor(private w: World) {}

  // ---- 끼고 있는 것 ----

  perk(k: keyof Perks) { const { worn } = this.w.player; let n = 0; for (const s of SLOTS) n += GEAR[worn[s]]?.perks?.[k] ?? 0; return n; }
  plus(id: string) { return this.w.player.plus[id] ?? 0; }
  /** 지금 든 무기의 공격력과 입은 옷의 방어력, HP. 강화까지 친 값 */
  get force() { const id = this.w.player.worn.무기; return forged(id, this.plus(id)); }
  get armor() { const id = this.w.player.worn.옷; return forged(id, this.plus(id)); }
  get hp() { const { worn } = this.w.player; let n = 0; for (const s of SLOTS) n += GEAR[worn[s]]?.hp ?? 0; return n; }

  wear(id: string) {
    const { w } = this, p = w.player, { slot } = GEAR[id];
    if (!p.own.includes(id) || p.worn[slot] === id) return;
    const full = p.hp / w.maxHp;
    p.worn[slot] = id;
    // 옷을 갈아입는 것으로 HP 를 채우거나 잃지 않는다
    if (p.hp > 0) p.hp = Math.max(1, Math.round(full * w.maxHp));
    if (slot === '무기') w.emit({ t: 'dress' });
  }

  // ---- 떨어지는 것 ----

  /** 잡은 것에서 무엇이 나오는지 정한다 */
  fall(e: Enemy) {
    const { w } = this, p = w.player, luck = (1 + this.perk('luck')) * (1 + p.stats.행운 * 0.003);
    if (!e.pays) return;
    if (e.grand) { this.drop(this.choose(e, this.rank(e)), 1, e.x, e.y); this.drop(SCRAP, 2 + Math.floor(w.rng.next() * 4) + (e.kind.boss ? 8 : 0), e.x, e.y); return; }
    this.dry++;
    if (w.rng.next() < (0.006 + this.dry * 0.0011) * luck) this.drop(this.choose(e, w.rng.next() < 0.1 + this.plain * 0.06 ? '희귀' : '고급'), 1, e.x, e.y);
    else if (w.rng.next() < 0.07 * luck) this.drop(SCRAP, 1, e.x, e.y);
  }
  /** 무리를 다 잡거나 사람을 구한 값. rare 는 희귀한 것이 나올 확률 */
  prize(e: Enemy, rare: number, x: number, y: number) {
    const { w } = this;
    this.drop(this.choose(e, w.rng.next() < rare * (1 + this.perk('luck') * 0.5) ? '희귀' : '고급'), 1, x, y);
    this.drop(SCRAP, 2 + Math.floor(w.rng.next() * 3), x, y);
  }
  /** 정예와 우두머리가 떨어뜨리는 등급 */
  private rank(e: Enemy): Grade {
    if (this.oath) { const g = this.oath; this.oath = undefined; return g; }
    const r = this.w.rng.next() / (1 + this.perk('luck') * 0.5), best = e.kind.boss || e.type === 'rat_king';
    if (r < (best ? 0.02 : 0.006)) return '전설';
    if (r < (best ? 0.75 : e.type === 'gold_rabbit' ? 0.22 : 0.09)) return '영웅';
    return r < 0.52 + this.plain * 0.08 ? '희귀' : '고급';
  }
  /** 그 놈이 떨어뜨릴 수 있는 것 가운데 하나. 아직 없는 것이 세 배로 잘 나온다. 그 등급이 없으면 가까운 등급에서 고른다 */
  private choose(e: Enemy, grade: Grade) {
    const { own } = this.w.player, mine = FOUND.filter((id) => GEAR[id].from!.some((k) => k === e.type || k === e.kin || (k === 'elite' && e.elite)));
    const want = gradeOf(FOUND.find((id) => GEAR[id].grade === grade)!), near = Math.min(...mine.map((id) => Math.abs(gradeOf(id) - want))), pool = mine.filter((id) => Math.abs(gradeOf(id) - want) === near);
    const weigh = (id: string) => (own.includes(id) ? 1 : 3);
    let r = this.w.rng.next() * pool.reduce((s, id) => s + weigh(id), 0);
    return pool.find((id) => (r -= weigh(id)) <= 0) ?? pool[0];
  }

  drop(id: string, n: number, x: number, y: number) {
    const { w } = this;
    if (id !== SCRAP) { this.dry = 0; this.plain = gradeOf(id) >= 2 ? 0 : this.plain + 1; }
    let to: [number, number] = [x, y];
    for (let i = 0; i < 12; i++) { const a = w.rng.next() * 6.283, d = w.rng.range(0.5, 1.2), q: [number, number] = [x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8]; if (!w.map.blocked(...q, 0.25)) { to = q; break; } }
    this.drops.push({ id, n, x, y, px: x, py: y, from: [x, y], to, t: 0, pulled: false });
    w.emit({ t: 'drop', id, x: to[0], y: to[1] });
  }

  step(dt: number) {
    const { w } = this, p = w.player, up = p.state !== 'dead' && p.state !== 'down';
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i], was = d.t;
      d.px = d.x; d.py = d.y; d.t += dt;
      if (d.t < HOP) { const k = d.t / HOP; d.x = lerp(d.from[0], d.to[0], k); d.y = lerp(d.from[1], d.to[1], k); continue; }
      if (was < HOP) {
        [d.x, d.y] = d.to; w.emit({ t: 'land', id: d.id, x: d.x, y: d.y });
        // 무엇이 떨어졌는지 소리로도 안다. 희귀부터는 낮은 울림이 하나 더 깔린다
        if (d.id !== SCRAP) { const { slot } = GEAR[d.id], fine = gradeOf(d.id) >= 2; w.sound(FALLS[slot], d.x, d.y, fine ? 1.1 : 0.6); if (fine) w.sound('level_up', d.x, d.y, gradeOf(d.id) > 2 ? 0.9 : 0.5); }
      }
      const far = dist(d.x, d.y, p.x, p.y);
      if (up && d.t > LIE && (d.pulled || far < PULL)) {
        d.pulled = true;
        const v = clamp(4 + (d.t - LIE) * 14, 4, 16) * dt;
        if (far < 0.45 + v) { this.drops.splice(i, 1); this.take(d); continue; }
        d.x += ((p.x - d.x) / far) * v; d.y += ((p.y - d.y) / far) * v;
      }
    }
  }
  private take(d: Drop) {
    const { w } = this;
    if (d.id === SCRAP) {
      if (!this.told && !w.player.scrap && !Object.keys(w.player.plus).length) { this.told = true; w.message('[쇳조각은 훈련장 옆 대장간에서 장비를 강화할 때 씁니다.]'); }
      w.player.scrap += d.n; w.emit({ t: 'word', x: w.player.x, y: w.player.y - 1.5, text: `쇳조각 +${d.n}`, color: '#c9d2dc' }); w.sound('hoe_stone', w.player.x, w.player.y, 0.35); return; }
    this.gain(d.id);
  }
  /** 못 주운 것까지 챙겨서 접속을 끊는다 */
  sweep() { for (const d of this.drops) this.take(d); this.drops = []; }

  /** 장비가 손에 들어온다. 빈 자리면 바로 끼고, 이미 있는 것이면 남는 것으로 센다 */
  gain(id: string) {
    const { w } = this, p = w.player, { slot, grade } = GEAR[id], had = p.own.includes(id), first = !p.seen.includes(id);
    if (had) p.spare[id] = (p.spare[id] ?? 0) + 1; else p.own.push(id);
    if (first) p.seen.push(id);
    if (!p.worn[slot] || (slot === '옷' && p.worn.옷 === '초보자의 옷')) this.wear(id);
    w.emit({ t: 'gear', id, had, first });
    if (first) w.field.envy(id, grade);
  }

  // ---- 내놓는 것 ----

  /** 하나를 내준다. 남는 것부터 나간다. 끼고 있던 것이면 남은 것 가운데 가장 센 것을 낀다 */
  part(id: string) {
    const { w } = this, p = w.player, { slot } = GEAR[id];
    if (p.spare[id]) { if (!--p.spare[id]) delete p.spare[id]; return true; }
    const rest = p.own.filter((k) => k !== id && GEAR[k].slot === slot);
    if (!p.own.includes(id) || (slot !== '장신구' && !rest.length)) return false;
    if (p.worn[slot] === id) { const best = rest.sort((a, b) => forged(b, this.plus(b)) - forged(a, this.plus(a)) || gradeOf(b) - gradeOf(a))[0]; if (best) this.wear(best); else p.worn[slot] = ''; }
    p.own = p.own.filter((k) => k !== id); delete p.plus[id]; delete this.heat[id];
    return true;
  }
  /** 거래소 시세. 많이 풀린 물건은 싸고 두드려 세진 물건은 비싸다. 이미 nth 개를 더 판 뒤의 값 */
  price(id: string, nth = 0) {
    const plus = nth < (this.w.player.spare[id] ?? 0) ? 0 : this.plus(id), up = 1 + plus * 0.08 + (plus >= 7 ? 0.4 : 0) + (plus >= MAX_PLUS ? 1 : 0);
    return Math.round(((GEAR[id].market ?? 0) * up * Math.max(0.35, 0.8 ** ((this.glut[id] ?? 0) + nth))) / 10) * 10;
  }
  /** 거래소에 올릴 수 있는 것. 남는 것은 그 수만큼 여러 줄이다 */
  get goods() {
    const { own, spare } = this.w.player;
    return own.filter((id) => GEAR[id].market).flatMap((id) => Array.from({ length: 1 + (spare[id] ?? 0) }, (_, nth) => ({ id, nth, price: this.price(id, nth) })));
  }
  sell(id: string) { if (GEAR[id]?.market && this.part(id)) this.glut[id] = (this.glut[id] ?? 0) + 1; }

  /** 녹일 수 있는 것과 나오는 쇳조각. 끼고 있는 것은 빼고, 남는 것부터 나간다 */
  get meltable() {
    const { own, spare, worn } = this.w.player;
    return own.filter((id) => spare[id] || !SLOTS.some((s) => worn[s] === id)).map((id) => ({ id, count: (spare[id] ?? 0) + (SLOTS.some((s) => worn[s] === id) ? 0 : 1), scrap: this.yields(id) }));
  }
  /** 하나를 녹이면 나오는 쇳조각. 강화한 것은 조금 더 나온다 */
  yields(id: string) { return MELT[GEAR[id].grade] + (this.w.player.spare[id] ? 0 : this.plus(id)); }
  /** 녹여서 쇳조각으로 만든다 */
  melt(id: string) {
    const { w } = this, p = w.player, n = this.yields(id);
    if (!this.part(id)) return 0;
    p.scrap += n; w.sound('hoe_stone', p.x, p.y, 1);
    return n;
  }

  // ---- 강화 ----

  canForge(id: string) { return GEAR[id].slot !== '장신구' && GEAR[id].power > 0 && this.plus(id) < MAX_PLUS; }
  /** 지금 두드리면 붙을 확률 */
  chance(id: string) { return Math.min(1, FORGE[this.plus(id)].chance + (this.heat[id] ?? 0) * FORGE_HEAT); }
  /** 한 번 두드린다. 실패해도 떨어지거나 부서지지 않는다 */
  forge(id: string): 'up' | 'miss' | 'short' {
    const { w } = this, p = w.player, step = FORGE[this.plus(id)];
    if (!this.canForge(id) || p.gold < step.gold || p.scrap < step.scrap) return 'short';
    const ok = w.rng.next() < this.chance(id);
    p.gold -= step.gold; p.scrap -= step.scrap;
    if (!ok) { this.heat[id] = (this.heat[id] ?? 0) + 1; return 'miss'; }
    delete this.heat[id]; p.plus[id] = this.plus(id) + 1;
    if (p.worn.무기 === id) w.emit({ t: 'dress' });
    if (p.plus[id] >= SHOWN) w.field.boast(id, p.plus[id]);
    return 'up';
  }
}
/** 이름 뒤에 붙는 강화 수치까지 */
export const called = (id: string, plus: number) => (plus ? `${id} +${plus}` : id);
export type { Slot };
