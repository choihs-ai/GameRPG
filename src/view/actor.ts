import { Container, Sprite, Texture } from 'pixi.js';
import type { Sheet } from '../core/assets';
import type { LpcFile } from './types';

export type WeaponSheets = { under: Sheet; over: Sheet };

/** 사람 하나. 무기 뒤쪽, 몸, 무기 앞쪽을 겹쳐 그린다 */
export class Actor {
  readonly view = new Container();
  private under = new Sprite();
  private body = new Sprite();
  private over = new Sprite();
  constructor(private lpc: LpcFile, private char: string, private sheet: Sheet, public weapon?: string, private weaponSheets?: WeaponSheets) {
    this.view.addChild(this.under, this.body, this.over);
  }
  setWeapon(id: string | undefined, sheets?: WeaponSheets) { this.weapon = id; this.weaponSheets = sheets; }
  has(anim: string) { return anim in this.lpc.characters[this.char].anims; }
  frames(anim: string) { return this.lpc.characters[this.char].anims[anim].frames; }

  /** (x,y) 는 발 위치(픽셀). 발은 64 칸의 위에서 62번째 줄에 있다 */
  pose(anim: string, frame: number, dir: number, x: number, y: number, o: { white?: boolean; alpha?: number; armed?: boolean; lift?: number } = {}) {
    const a = this.lpc.characters[this.char].anims[anim], d = a.dirs === 4 ? dir : 0, f = Math.min(frame, a.frames - 1);
    this.body.texture = this.sheet.get(f * 64, (a.row + d) * 64, 64, 64, o.white);
    const top = -62 - (o.lift ?? 0);
    this.body.position.set(-32, top);
    const w = o.armed !== false && this.weapon ? this.lpc.weapons[this.weapon].anims[anim] : undefined;
    for (const side of ['under', 'over'] as const) {
      const s = this[side];
      if (!w || !this.weaponSheets) { s.texture = Texture.EMPTY; continue; }
      s.texture = this.weaponSheets[side].get(f * w.size, w.y + (w.dirs === 4 ? d : 0) * w.size, w.size, w.size, o.white);
      s.position.set(-w.size / 2, top + 32 - w.size / 2);
    }
    this.view.position.set(x, y);
    this.view.zIndex = y;
    this.view.alpha = o.alpha ?? 1;
  }
  /** 지금 모습 그대로의 잔상 */
  ghost() {
    const c = new Container();
    const s = new Sprite(this.body.texture);
    s.position.copyFrom(this.body.position);
    c.addChild(s);
    c.position.copyFrom(this.view.position);
    c.zIndex = this.view.zIndex - 1;
    return c;
  }
}
