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
  /** 두드려 세진 칼의 빛. 칼 모양을 네 쪽으로 한 도트씩 밀어 겹친다 */
  private halo: { side: 'under' | 'over'; s: Sprite; dx: number; dy: number }[] = [];
  constructor(private lpc: LpcFile, private char: string, private sheet: Sheet, public weapon?: string, private weaponSheets?: WeaponSheets) {
    this.view.addChild(this.under, this.body, this.over);
  }
  setWeapon(id: string | undefined, sheets?: WeaponSheets) { this.weapon = id; this.weaponSheets = sheets; }
  /** 빛의 색과 세기. 0 이면 끈다 */
  shine(tint: number, alpha: number) {
    if (alpha > 0 && !this.halo.length) for (const side of ['under', 'over'] as const) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const s = new Sprite(); s.blendMode = 'add';
      this.view.addChildAt(s, side === 'under' ? 0 : this.view.getChildIndex(this.over));
      this.halo.push({ side, s, dx, dy });
    }
    for (const { s } of this.halo) { s.visible = alpha > 0; s.tint = tint; s.alpha = alpha; }
  }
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
      const rays = this.halo.filter((r) => r.side === side);
      if (!w || !this.weaponSheets) { s.texture = Texture.EMPTY; for (const r of rays) r.s.texture = Texture.EMPTY; continue; }
      s.texture = this.weaponSheets[side].get(f * w.size, w.y + (w.dirs === 4 ? d : 0) * w.size, w.size, w.size, o.white);
      s.position.set(-w.size / 2, top + 32 - w.size / 2);
      for (const r of rays) if (r.s.visible) { r.s.texture = this.weaponSheets[side].get(f * w.size, w.y + (w.dirs === 4 ? d : 0) * w.size, w.size, w.size, true); r.s.position.set(s.x + r.dx, s.y + r.dy); }
    }
    this.view.position.set(x, y);
    this.view.zIndex = y;
    this.view.alpha = o.alpha ?? 1;
  }
  /** 지금 모습 그대로의 잔상 */
  ghost() {
    const c = new Container();
    for (const part of [this.under, this.body, this.over]) {
      if (part.texture === Texture.EMPTY) continue;
      const s = new Sprite(part.texture);
      s.position.copyFrom(part.position);
      c.addChild(s);
    }
    c.position.copyFrom(this.view.position);
    c.zIndex = this.view.zIndex - 1;
    return c;
  }
}
