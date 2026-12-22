import { Container, Sprite, Texture, ImageSource } from 'pixi.js';
import type { GameMap } from '../sim/map';

const CHUNK = 16, T = 32;

/** 바닥을 16x16 타일씩 한 장으로 구워 화면 근처만 들고 있는다 */
export class Ground {
  readonly view = new Container();
  private chunks = new Map<string, Sprite>();
  constructor(private map: GameMap, private sheet: CanvasImageSource) {}

  /** 칸마다 늘 같은 값이 나오는 난수 */
  private noise(x: number, y: number, salt: number) {
    let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  private bake(cx: number, cy: number) {
    const c = document.createElement('canvas');
    c.width = c.height = CHUNK * T;
    const g = c.getContext('2d')!, { w, h, base } = this.map.area, tiles = this.map.tiles.ground;
    const put = (name: string, col: number, row: number, x: number, y: number) => {
      const [gx, gy] = tiles[name];
      g.drawImage(this.sheet, gx + col * T, gy + row * T, T, T, (x - cx * CHUNK) * T, (y - cy * CHUNK) * T, T, T);
    };
    const x1 = Math.min(w, (cx + 1) * CHUNK), y1 = Math.min(h, (cy + 1) * CHUNK);
    for (let y = cy * CHUNK; y < y1; y++)
      for (let x = cx * CHUNK; x < x1; x++) put(base, this.noise(x, y, 0) < 0.22 ? Math.floor(this.noise(x, y, 1) * 3) : 1, 5, x, y);
    this.map.layers.forEach(({ ground, cells }, n) => {
      const on = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || cells.has(y * w + x);
      for (let y = cy * CHUNK; y < y1; y++)
        for (let x = cx * CHUNK; x < x1; x++) {
          if (!cells.has(y * w + x)) continue;
          const N = on(x, y - 1), S = on(x, y + 1), E = on(x + 1, y), W = on(x - 1, y);
          let col = 1, row = 3;
          if (!(N && S && E && W)) { col = !W ? 0 : !E ? 2 : 1; row = !N ? 2 : !S ? 4 : 3; }
          else if (!on(x + 1, y + 1)) { col = 1; row = 0; }
          else if (!on(x - 1, y + 1)) { col = 2; row = 0; }
          else if (!on(x + 1, y - 1)) { col = 1; row = 1; }
          else if (!on(x - 1, y - 1)) { col = 2; row = 1; }
          else if (ground !== 'soil' && this.noise(x, y, n + 2) < 0.3) { col = Math.floor(this.noise(x, y, n + 9) * 3); row = 5; }
          put(ground, col, row, x, y);
        }
    });
    const s = new Sprite(new Texture({ source: new ImageSource({ resource: c, scaleMode: 'nearest' }) }));
    s.position.set(cx * CHUNK * T, cy * CHUNK * T);
    return s;
  }

  /** 화면에 보이는 범위(픽셀)를 받아 필요한 조각을 굽고 먼 것은 버린다 */
  show(x0: number, y0: number, x1: number, y1: number) {
    const S = CHUNK * T, { w, h } = this.map.area;
    const near = (v: number, max: number) => Math.min(Math.max(Math.floor(v / S), 0), Math.ceil(max / CHUNK) - 1);
    let baked = 0;
    for (let cy = near(y0, h); cy <= near(y1, h); cy++)
      for (let cx = near(x0, w); cx <= near(x1, w); cx++) {
        const k = `${cx},${cy}`;
        if (this.chunks.has(k)) continue;
        const s = this.bake(cx, cy);
        this.chunks.set(k, s);
        this.view.addChild(s);
        baked++;
      }
    if (baked) for (const [k, s] of this.chunks)
      if (s.x > x1 + S * 2 || s.x + S < x0 - S * 2 || s.y > y1 + S * 2 || s.y + S < y0 - S * 2) { this.chunks.delete(k); s.destroy({ texture: true, textureSource: true }); }
  }
}
