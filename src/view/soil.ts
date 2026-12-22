import { Container, Sprite } from 'pixi.js';
import { Sheet } from '../core/assets';
import { CROPS } from '../content/items';
import { STROKES } from '../sim/farm';
import type { World } from '../sim/world';

const T = 32, H = 16;
/** 칸마다 늘 같은 값이 나오는 난수 */
const noise = (x: number, y: number) => { let h = Math.imul(x + 11, 374761393) ^ Math.imul(y + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** 갈린 땅과 그 위에 난 것. 반 칸씩 갈리니까 그림도 16픽셀 조각으로 맞춘다 */
export class Soil {
  readonly view = new Container();
  private cells = new Map<number, Container>();
  private crops = new Map<number, Sprite>();
  private w: number;
  private barley: Sheet;

  constructor(private sim: World, private ground: Sheet, private field: Sheet, private standing: Container) {
    this.w = sim.map.area.w;
    // 다 자란 보리는 밀밭 그림의 윗단과 밑단을 이어 한 줄짜리로 만든다
    const c = document.createElement('canvas'), g = c.getContext('2d')!, [wx, wy] = sim.map.tiles.ground.wheat;
    c.width = T * 3; c.height = T;
    g.drawImage(ground.image, wx, wy + T * 2, T * 3, H, 0, 0, T * 3, H); g.drawImage(ground.image, wx, wy + T * 4 + H - 6, T * 3, H + 6, 0, H - 6, T * 3, H + 6);
    this.barley = new Sheet(c);
    this.refresh();
  }

  /** 바뀐 칸과 그 둘레만 다시 그린다. 칸을 안 주면 전부 */
  refresh(x?: number, y?: number) {
    if (x !== undefined && y !== undefined) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.cell(x + i, y + j); return; }
    const all = new Set<number>([...this.cells.keys(), ...this.sim.farm.patch]);
    for (const s of this.sim.farm.strips) for (let k = 0; k < STROKES / 2; k++) all.add(s.y * this.w + s.x + k);
    for (const k of all) this.cell(k % this.w, Math.floor(k / this.w));
  }

  private put(into: Container, name: string, x: number, y: number, frame = 0) {
    const d = this.sim.map.tiles.props[name], s = new Sprite(this.field.get(d.x + frame * T, d.y, d.w, d.h));
    s.position.set(x * T, (y + 1) * T - d.h);
    into.addChild(s);
    return s;
  }

  private cell(x: number, y: number) {
    const { farm, clock, map } = this.sim, key = y * this.w + x, strip = farm.stripAt(x, y), level = farm.level(x, y);
    this.cells.get(key)?.destroy({ children: true }); this.cells.delete(key);
    this.crops.get(key)?.destroy(); this.crops.delete(key);
    if (!strip && !level) return;
    const c = new Container(), on = (hx: number, cy: number) => (farm.level(hx >> 1, cy) & (hx & 1 ? 2 : 1)) !== 0;
    const [gx, gy] = map.tiles.ground.field_soil;
    for (const half of [0, 1]) {
      const hx = x * 2 + half;
      if (!on(hx, y)) continue;
      const W = on(hx - 1, y), E = on(hx + 1, y), right = !W ? 0 : !E ? 1 : half;
      for (const low of [0, 1]) {
        const v = low ? 1 : -1, side = right ? 1 : -1, edgeX = right ? !E : !W, edgeY = !on(hx, y + v);
        let col = edgeX ? (right ? 2 : 0) : 1, row = edgeY ? (low ? 4 : 2) : 3;
        if (!edgeX && !edgeY && !on(hx + side, y + v)) { col = right ? 1 : 2; row = low ? 0 : 1; }
        const s = new Sprite(this.ground.get(gx + col * T + right * H, gy + row * T + low * H, H, H));
        s.position.set(x * T + half * H, y * T + low * H);
        c.addChild(s);
      }
    }
    if (strip) {
      const age = clock.day - strip.day, n = noise(x, y);
      if (strip.crop) {
        const crop = CROPS[strip.crop], grown = Math.min(crop.days, clock.day - strip.planted), [name, frame] = crop.art[Math.min(crop.art.length - 1, grown)];
        let s: Sprite;
        if (name === 'wheat') { s = new Sprite(this.barley.get((x === strip.x ? 0 : x === strip.x + STROKES / 2 - 1 ? 2 : 1) * T, 0, T, T)); s.position.set(x * T, y * T); this.standing.addChild(s); }
        else { s = this.put(this.standing, name, x, y, frame); s.y -= 2; }
        s.zIndex = (y + 0.95) * T;
        this.crops.set(key, s);
      } else if (!farm.mine && strip.done === STROKES && age > 0) this.put(c, `sprout_${Math.min(3, Math.ceil(age / 2))}`, x, y);
      else if (!level) this.put(c, n < 0.45 ? 'weeds_a' : n < 0.8 ? 'weeds_b' : 'weeds_c', x, y).alpha = 0.95;
    }
    this.cells.set(key, c);
    this.view.addChild(c);
  }

  show(x0: number, y0: number, x1: number, y1: number) {
    const seen = (k: number) => { const x = (k % this.w) * T, y = Math.floor(k / this.w) * T; return x + T > x0 && x < x1 && y + T * 2 > y0 && y - T < y1; };
    for (const [k, c] of this.cells) c.visible = seen(k);
    for (const [k, s] of this.crops) s.visible = seen(k);
  }
}
