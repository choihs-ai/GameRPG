import { clamp, dist, LEFT, RIGHT } from '../core/math';
import { STRIPS, STRIP_LEN } from '../content/borimok';
import { CROPS } from '../content/items';

/** 한 이랑 = 괭이질 12번. 한 번에 반 칸씩 나아간다 (8-4) */
export const STROKES = STRIP_LEN * 2;
/** 한 번에 맡는 이랑, 만묘농이 열리는 이랑, 한 이랑 값 */
export const A_DAY = 10, FOR_HIDDEN = 30, COINS = 3;
export const GRADES = ['희귀', '영웅', '전설'] as const;
/** 등급마다 경작지 위에서 [주는 피해, 받는 피해] 배율 */
export const SOIL_POWER: [number, number][] = [[1.15, 0.9], [1.2, 0.85], [1.28, 0.8]];
export const TILL_COOL = 20;

export interface Strip { x: number; y: number; /** 간 괭이질 수 */ done: number; /** 오른쪽으로 가면 1 */ dir: 1 | -1; /** 다 간 날 */ day: number; crop: string; planted: number }
export interface HoeSpot { i: number; dir: 1 | -1 }

export class Farm {
  strips: Strip[] = STRIPS.map((s) => ({ ...s, done: 0, dir: 1, day: 0, crop: '', planted: 0 }));
  /** 평생 간 이랑과 지금 맡은 것 가운데 간 이랑 */
  total = 0; today = 0;
  /** 일을 맡았는지. 하룻밤이 지나면 다시 물어봐야 한다 */
  quest = false;
  /** 어머니에게 괭이 잡는 법을 배웠는지. 배운 뒤부터 박자가 보인다 */
  taught = false;
  strokes = 0; good = 0;
  /** 밭갈이로 간 칸. 하룻밤이면 도로 굳는다 */
  patch = new Set<number>();
  /** 오늘 쓴 씨앗 자루 */
  seeds = 0;
  /** 밭 주인이 됐는지 */
  mine = false;
  /** 지금 가는 이랑과 박자 */
  at?: HoeSpot;
  t = 0; beat = 1.25; fumbled = false; last: '' | 'good' | 'late' | 'early' = '';
  private cell = new Map<number, number>();

  constructor(private w: number) {
    this.strips.forEach((s, i) => { for (let k = 0; k < STRIP_LEN; k++) this.cell.set(s.y * w + s.x + k, i); });
  }

  /** 지금 맡은 뙈기의 첫 이랑 번호 */
  get plot() { return Math.floor((this.total % this.strips.length) / A_DAY) * A_DAY; }
  /** 일을 새로 맡는다. 예전에 갈았던 뙈기면 그새 풀이 다시 났다 */
  take() {
    this.quest = true; this.today = this.total % A_DAY;
    if (!this.today) for (let i = this.plot; i < this.plot + A_DAY; i++) Object.assign(this.strips[i], { done: 0, day: 0 });
  }
  get left() { return this.mine ? Infinity : this.quest ? A_DAY - this.today : 0; }

  stripAt(x: number, y: number) { const i = this.cell.get(Math.floor(y) * this.w + Math.floor(x)); return i === undefined ? undefined : this.strips[i]; }

  /** 그 칸이 얼마나 갈렸는지. 1 은 왼쪽 반, 2 는 오른쪽 반, 3 은 전부 */
  level(cx: number, cy: number): number {
    const k = cy * this.w + cx;
    if (this.patch.has(k)) return 3;
    const i = this.cell.get(k);
    if (i === undefined) return 0;
    const s = this.strips[i], h = (cx - s.x) * 2, dug = (n: number) => (s.dir === 1 ? n < s.done : n >= STROKES - s.done);
    return (dug(h) ? 1 : 0) | (dug(h + 1) ? 2 : 0);
  }
  tilled(x: number, y: number) { return (this.level(Math.floor(x), Math.floor(y)) & (x % 1 < 0.5 ? 1 : 2)) !== 0; }

  private open(i: number) {
    const s = this.strips[i];
    return s.done < STROKES && !s.crop && (this.mine || (this.left > 0 && i >= this.plot && i < this.plot + A_DAY));
  }
  /** 괭이질하는 동안 서 있을 자리 */
  stand({ i, dir }: HoeSpot): [number, number] {
    const s = this.strips[i], n = s.done / 2;
    return [dir === 1 ? s.x + n - 0.6 : s.x + STRIP_LEN - n + 0.6, s.y + 0.66];
  }
  /** 가까이에서 갈 수 있는 이랑. 새 이랑은 양쪽 끝에서, 갈다 만 이랑은 멈춘 데서 잇는다 */
  spot(x: number, y: number, near = 1.25): HoeSpot | undefined {
    let best: HoeSpot | undefined;
    this.strips.forEach((s, i) => {
      if (Math.abs(s.y + 0.6 - y) > near || !this.open(i)) return;
      for (const dir of s.done ? [s.dir] : ([1, -1] as const)) {
        const [px, py] = this.stand({ i, dir }), d = dist(x, y, px, py) + (s.done ? -0.2 : 0);
        if (d < near) { near = d; best = { i, dir }; }
      }
    });
    return best;
  }
  /** 심거나 거둘 수 있는 이랑 */
  bed(x: number, y: number, day: number): { i: number; ripe: boolean } | undefined {
    if (!this.mine) return;
    const i = this.strips.findIndex((s) => Math.floor(y) === s.y && x > s.x - 0.9 && x < s.x + STRIP_LEN + 0.9 && (s.crop ? this.ripe(s, day) : s.done === STROKES));
    return i < 0 ? undefined : { i, ripe: !!this.strips[i].crop };
  }
  ripe(s: Strip, day: number) { return !!s.crop && day - s.planted >= CROPS[s.crop].days; }

  /** 기본 박자. 많이 갈수록, 인내가 높을수록 짧다. 처음엔 한 이랑 15초 */
  base(endure: number) { return (1.25 - 0.45 * clamp(this.total / FOR_HIDDEN, 0, 1)) * (1 - Math.min(0.3, endure * 0.01)); }
  get window() { return Math.max(0.1, this.beat * 0.15); }

  start(spot: HoeSpot, endure: number) {
    const s = this.strips[spot.i];
    if (!s.done) s.dir = spot.dir;
    this.at = spot;
    this.beat = Math.min(this.beat, this.base(endure)); this.t = this.beat; this.fumbled = true; this.last = '';
  }
  stop() { this.at = undefined; this.beat = 9; this.last = ''; }

  /**
   * 괭이를 내리친다. 덜 들린 괭이는 땅에 안 박히고 박자만 흐트러진다.
   * 박자에 맞으면 다음 박자가 조금 빨라진다.
   */
  strike(endure: number, held = false): 'early' | 'late' | 'good' {
    const base = this.base(endure), off = this.t - this.beat;
    if (off < -this.window) { this.beat = Math.max(this.beat, base); this.fumbled = true; return (this.last = 'early'); }
    const good = !held && !this.fumbled && this.taught && off <= this.window;
    this.beat = clamp(good ? this.beat * 0.93 : this.beat * 1.06, 0.5, base);
    this.t = 0; this.fumbled = false; this.strokes++;
    if (good) this.good++;
    return (this.last = good ? 'good' : 'late');
  }

  /** 밤사이 일어나는 일 */
  newDay() {
    this.quest = false; this.seeds = 0; this.patch.clear(); this.stop();
    if (this.mine) for (const s of this.strips) if (!s.crop) { s.done = 0; s.day = 0; }
  }
}
export const facing = (dir: 1 | -1) => (dir === 1 ? RIGHT : LEFT);
