import { dirOf, dist, type Dir } from '../core/math';
import type { NpcDef } from '../content/npcs';

export class Npc {
  x: number; y: number; px: number; py: number;
  face: Dir;
  /** 말을 거는 동안은 하던 일을 멈춘다 */
  talking = false;
  step = 0; t = 0; swings = 0;
  /** 휘두르는 중이면 0~1, 아니면 -1 */
  swing = -1;
  walked = 0; moving = false;
  tags = new Set<string>();
  times = 0;

  constructor(readonly def: NpcDef) {
    [this.x, this.y] = def.at; this.px = this.x; this.py = this.y; this.face = def.face;
  }

  /** 돌려주는 값이 true 면 이 순간 허수아비를 쳤다 */
  update(dt: number, player: { x: number; y: number }): boolean {
    this.px = this.x; this.py = this.y; this.moving = false;
    const job = this.def.routine?.[this.step];
    if (!job || this.talking) { this.swing = -1; return false; }
    const next = () => { this.step = (this.step + 1) % this.def.routine!.length; this.t = 0; this.swings = 0; };
    this.t += dt;
    if ('wait' in job) { if (this.t >= job.wait) next(); }
    else if ('face' in job) { this.face = job.face; next(); }
    else if ('go' in job) {
      const [tx, ty] = job.go, d = dist(this.x, this.y, tx, ty), go = Math.min(d, 2.3 * dt);
      if (d < 0.05) { next(); return false; }
      const nx = this.x + ((tx - this.x) / d) * go, ny = this.y + ((ty - this.y) / d) * go;
      this.face = dirOf(tx - this.x, ty - this.y, this.face);
      if (dist(nx, ny, player.x, player.y) < 0.7 && dist(this.x, this.y, player.x, player.y) > dist(nx, ny, player.x, player.y)) return false;
      this.x = nx; this.y = ny; this.walked += go; this.moving = true;
    } else {
      const each = 0.62, was = this.swing;
      this.swing = this.t / each - this.swings;
      if (this.swing >= 1) { this.swings++; this.swing = 0; if (this.swings >= job.swing) { this.swing = -1; next(); } }
      return was < 0.35 && this.swing >= 0.35;
    }
    return false;
  }
}
