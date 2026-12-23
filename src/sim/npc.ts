import { dirOf, dist, type Dir } from '../core/math';
import type { NpcDef, Step } from '../content/npcs';

/** 한 번 휘두르는 데 걸리는 시간과, 그 가운데 닿는 순간. 여기 없으면 칼이다 */
const BEAT: Record<string, [each: number, at: number]> = { hoe: [1.3, 0.6], watering_can: [1.3, 0.6], hammer: [0.95, 0.5] };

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
  /** 로그아웃했는지. 유저만 그런다 */
  gone = false;
  /** 하던 일을 놓고 갈 데 */
  errand?: { trail: [number, number][]; then: () => void; pace?: number };
  /** 제 일을 놓고 서서 지켜보는지. 이야기가 붙들어 둔 동안 */
  hold = false;
  /** 바닥에 쓰러져 있는지 */
  lie = false;
  /** 이야기 도중에 뽑아 든 칼 */
  blade?: string;
  /** 다음 혼잣말까지 남은 시간 */
  mutter = 6;
  private phase = '';

  constructor(readonly def: NpcDef) {
    [this.x, this.y] = def.at; this.px = this.x; this.py = this.y; this.face = def.face;
  }

  routine(phase = this.phase): Step[] | undefined { return this.def.hours?.[phase] ?? this.def.routine; }

  /** 새 날이 되면 자리로 돌아온다 */
  reset() {
    [this.x, this.y] = this.def.at; this.px = this.x; this.py = this.y; this.face = this.def.face;
    this.step = this.t = this.swings = 0; this.swing = -1; this.talking = this.gone = this.moving = this.hold = this.lie = false; this.errand = this.blade = undefined; this.phase = '';
  }

  /** 돌려주는 값이 true 면 이 순간 휘두른 것이 닿았다 */
  update(dt: number, player: { x: number; y: number }, phase: string): boolean {
    this.px = this.x; this.py = this.y; this.moving = false;
    if (this.gone || this.lie) return false;
    if (phase !== this.phase) { const was = this.routine(); this.phase = phase; if (this.routine() !== was) { this.step = this.t = this.swings = 0; this.swing = -1; } }
    if (this.talking) { this.swing = -1; return false; }
    if (this.errand) {
      this.swing = -1;
      const { trail, then, pace } = this.errand;
      if (this.walk(...trail[0], (pace ?? 3.4) * dt, player)) { trail.shift(); if (!trail.length) { this.errand = undefined; this.step = this.t = 0; then(); } }
      return false;
    }
    if (this.hold) { this.swing = -1; this.face = dirOf(player.x - this.x, player.y - this.y, this.face); return false; }
    const jobs = this.routine(), job = jobs?.[this.step % jobs.length];
    if (!jobs || !job) { this.swing = -1; return false; }
    const next = () => { this.step = (this.step + 1) % jobs.length; this.t = 0; this.swings = 0; };
    this.t += dt;
    if ('wait' in job) { if (this.t >= job.wait) next(); }
    else if ('face' in job) { this.face = job.face; next(); }
    else if ('go' in job) { if (this.walk(...job.go, 2.3 * dt, player)) next(); }
    else {
      const [each, at] = BEAT[this.def.weapon ?? ''] ?? [0.62, 0.35], was = this.swing;
      this.swing = this.t / each - this.swings;
      if (this.swing >= 1) { this.swings++; this.swing = 0; if (this.swings >= job.swing) { this.swing = -1; next(); } }
      return was < at && this.swing >= at;
    }
    return false;
  }

  /** 도착했으면 true */
  private walk(tx: number, ty: number, step: number, player: { x: number; y: number }) {
    const d = dist(this.x, this.y, tx, ty), go = Math.min(d, step);
    if (d < 0.05) return true;
    const nx = this.x + ((tx - this.x) / d) * go, ny = this.y + ((ty - this.y) / d) * go;
    this.face = dirOf(tx - this.x, ty - this.y, this.face);
    if (dist(nx, ny, player.x, player.y) < 0.7 && dist(this.x, this.y, player.x, player.y) > dist(nx, ny, player.x, player.y)) return false;
    this.x = nx; this.y = ny; this.walked += go; this.moving = true;
    return false;
  }
}
