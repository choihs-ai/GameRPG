import { Sheet } from '../core/assets';
import type { Ramp } from '../content/gear';
import type { WeaponSheets } from './actor';

/** 강철검 그림에 쓰인 쇠 색. 어두운 것부터. 맨 앞 둘은 같은 자리다 */
const STEEL: [number, number, number, number][] = [[29, 19, 30, 0], [46, 37, 51, 0], [77, 74, 93, 1], [114, 107, 126, 2], [134, 126, 127, 3], [196, 181, 159, 4], [255, 255, 255, 5]];

function dye(from: Sheet, ramp: Ramp) {
  const c = document.createElement('canvas');
  c.width = from.image.width; c.height = from.image.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(from.image, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height), px = new Uint32Array(data.data.buffer);
  // 한 칸이 거꾸로 (알파, 파랑, 초록, 빨강) 순서로 들어 있다
  const swap = new Map(STEEL.map(([r, gr, b, i]) => { const n = parseInt(ramp[i].slice(1), 16); return [(b << 16) | (gr << 8) | r, ((n & 255) << 16) | (n & 0xff00) | (n >> 16)]; }));
  for (let i = 0; i < px.length; i++) {
    if (!px[i]) continue;
    const to = swap.get(px[i] & 0xffffff);
    if (to !== undefined) px[i] = (px[i] & 0xff000000) | to;
  }
  g.putImageData(data, 0, 0);
  return new Sheet(c, from);
}

/** 칼마다 다른 쇠 색. 그림은 하나고 색만 바꾼다. 한 벌이 30MB 쯤이라 방금 쓰던 것까지만 들고 있는다 */
export class Smithy {
  private kept: { name: string; sheets: WeaponSheets }[] = [];
  dyed(name: string, base: WeaponSheets, ramp: Ramp): WeaponSheets {
    const i = this.kept.findIndex((k) => k.name === name);
    const one = i < 0 ? { name, sheets: { under: dye(base.under, ramp), over: dye(base.over, ramp) } } : this.kept.splice(i, 1)[0];
    this.kept.unshift(one);
    return one.sheets;
  }
  /** 새 칼로 바꿔 든 다음에 부른다. 쥐고 있는 그림을 먼저 치우면 안 된다 */
  tidy() { while (this.kept.length > 2) { const { sheets } = this.kept.pop()!; sheets.under.drop(); sheets.over.drop(); } }
}
