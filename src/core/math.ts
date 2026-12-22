/** 방향 번호는 LPC 시트의 줄 순서와 같다: 위, 왼쪽, 아래, 오른쪽 */
export type Dir = 0 | 1 | 2 | 3;
export const UP = 0, LEFT = 1, DOWN = 2, RIGHT = 3;
export const DIR_X = [0, -1, 0, 1], DIR_Y = [-1, 0, 1, 0];

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** 두 각도의 차이 (0 ~ PI) */
export function angleGap(a: number, b: number) {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/** 대각선에서 방향이 떨리지 않게 지금 보는 쪽을 조금 더 쳐준다 */
export function dirOf(x: number, y: number, now: Dir): Dir {
  if (x === 0 && y === 0) return now;
  const side = Math.abs(x) * (now === LEFT || now === RIGHT ? 1.25 : 1);
  const front = Math.abs(y) * (now === UP || now === DOWN ? 1.25 : 1);
  return side > front ? (x < 0 ? LEFT : RIGHT) : y < 0 ? UP : DOWN;
}

/** 씨앗이 같으면 같은 순서로 나오는 난수 (mulberry32) */
export class Rng {
  constructor(private s = 1) {}
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number) { return lo + this.next() * (hi - lo); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
}
