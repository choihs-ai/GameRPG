import { Container, ImageSource, Sprite, Texture } from 'pixi.js';
import { textTexture } from './text';

const MAX = 420;
interface Bit { /** 끝날 때의 가로세로 배율. 있으면 처음 배율에서 여기까지 변한다 */ to?: [number, number]; at?: [number, number]; s: Sprite; x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; t: number; life: number; frames?: Texture[]; fade: boolean; drag: number; floor: boolean }

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return new Texture({ source: new ImageSource({ resource: c, scaleMode: 'nearest' }) });
}
const disc = (g: CanvasRenderingContext2D, cx: number, cy: number, r: number, ry = r) => {
  for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(r); x <= r; x++) if ((x / r) ** 2 + (y / ry) ** 2 <= 1) g.fillRect(cx + x, cy + y, 1, 1);
};
/** 맞은 자리에 튀는 빛. 가운데서 뻗는 짧은 선을 도트로 찍는다 */
function burst(size: number, rays: number, turn: number, from: number, to: number, core: number) {
  return canvas(size, size, (g) => {
    const m = size / 2;
    g.fillStyle = '#fff';
    if (core) disc(g, m, m, core);
    for (let i = 0; i < rays; i++) {
      const a = turn + (i / rays) * Math.PI * 2, long = i % 2 ? 0.62 : 1;
      for (let r = from; r < to * long; r += 0.5) {
        const wide = r < (from + to * long) / 2 ? 2 : 1;
        g.fillRect(Math.round(m + Math.cos(a) * r - wide / 2), Math.round(m + Math.sin(a) * r - wide / 2), wide, wide);
      }
    }
  });
}
/** 크게 벨 때 칼끝을 따라 남는 초승달 */
function crescent(r: number, thick: number, half: number) {
  const size = r * 2 + 4;
  return canvas(size, size, (g) => {
    const m = size / 2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - m, y - m), a = Math.abs(Math.atan2(y - m, x - m));
      const w = thick * Math.cos((a / half) * (Math.PI / 2));
      if (a < half && d <= r && d > r - w) { g.fillStyle = d > r - w * 0.4 ? '#fff' : 'rgba(255,240,205,.55)'; g.fillRect(x, y, 1, 1); }
    }
  });
}

export class Fx {
  /** 사람과 같이 앞뒤가 정해지는 것과 늘 위에 뜨는 것 */
  readonly low = new Container();
  readonly high = new Container();
  private bits: Bit[] = [];
  /** px 는 글자 한 도트가 차지하는 화면 픽셀 */
  private floats: { s: Container; x: number; y: number; t: number; vx: number; px: number; life: number; word?: boolean; tall?: number }[] = [];
  private dot = Texture.WHITE;
  private puff = [4, 4.5, 3.5, 2].map((r) => canvas(10, 10, (g) => { g.fillStyle = '#fff'; disc(g, 5, 5, r); if (r < 4) { g.clearRect(3, 3, 3, 3); } }));
  private sparks = [0, 0.35, 0.7].map((turn) => [burst(28, 6, turn, 0, 9, 4), burst(28, 6, turn, 4, 12, 0), burst(28, 6, turn, 8, 13, 0)]);
  private bigSparks = [0, 0.35].map((turn) => [burst(48, 10, turn, 0, 16, 7), burst(48, 10, turn, 6, 22, 0), burst(48, 10, turn, 14, 23, 0)]);
  private arc = crescent(58, 13, 1.35);
  private halo = crescent(66, 11, Math.PI * 1.02);
  /** 한칼이 지나간 자리. 가운데가 두껍고 양 끝이 뾰족하다 */
  private gash = canvas(256, 9, (g) => { g.fillStyle = '#fff'; for (let x = 0; x < 256; x++) { const h = Math.max(1, Math.round(9 * Math.sin((x / 255) * Math.PI) ** 0.7)); g.fillRect(x, Math.floor((9 - h) / 2), 1, h); } });
  /** 땅이 갈라진 금 */
  private cracks = canvas(180, 126, (g) => {
    g.fillStyle = '#2a1a14';
    for (let i = 0; i < 11; i++) {
      let a = (i / 11) * Math.PI * 2 + (i % 3) * 0.12, x = 90, y = 63;
      for (let r = 0, long = 52 + ((i * 17) % 30); r < long; r++) { if (r % 9 === 8) a += ((i * 7 + r) % 5 - 2) * 0.2; x += Math.cos(a); y += Math.sin(a) * 0.7; g.fillRect(Math.round(x), Math.round(y), r < long * 0.5 ? 2 : 1, r < long * 0.35 ? 2 : 1); }
    }
  });
  /** 전리품에서 솟는 빛기둥. 아래가 밝다. 도트가 보이게 단을 지어 옅어진다 */
  readonly beam = canvas(20, 64, (g) => {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 20; x++) {
      const side = 1 - Math.abs(x - 9.5) / 10, a = Math.round(side ** 1.6 * (y / 63) ** 1.3 * 7) / 7;
      if (a > 0) { g.fillStyle = `rgba(255,255,255,${(a * 0.8).toFixed(2)})`; g.fillRect(x, y, 1, 1); }
    }
  });
  /** 앞으로 뻗어 나가는 검기 */
  readonly blade = crescent(26, 9, 1.25);
  private clash = [0, 0.3].map((turn) => [burst(72, 8, turn, 0, 26, 9), burst(72, 8, turn, 8, 35, 0), burst(72, 8, turn, 22, 35, 0)]);
  readonly shadow = canvas(26, 11, (g) => { g.fillStyle = '#14101e'; disc(g, 13, 5, 12, 4.4); });
  readonly glow = canvas(128, 128, (g) => {
    // 고리가 보이지 않게 칸마다 조금씩 흩뜨린다
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const d = 1 - Math.hypot(x - 63.5, y - 63.5) / 63, grain = (((x * 7 + y * 13) % 5) - 2) * 0.012;
      const a = d > 0 ? 0.42 * d * d + grain * d : 0;
      if (a > 0) { g.fillStyle = `rgba(255,168,76,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1); }
    }
  });
  /** 게임 픽셀 하나가 차지하는 화면 픽셀. 글자를 이것과 따로 정수배로 그리려고 안다 */
  scale = 4;

  private add(tex: Texture, x: number, y: number, o: Partial<Bit> & { tint?: number; size?: number; scale?: number | [number, number]; high?: boolean; rotation?: number; add?: boolean }) {
    if (this.bits.length >= MAX) return;
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    if (tex === this.dot) s.scale.set((o.size ?? 1) / tex.width);
    if (typeof o.scale === 'number') s.scale.set(o.scale); else if (o.scale) s.scale.set(...o.scale);
    s.tint = o.tint ?? 0xffffff;
    s.rotation = o.rotation ?? 0;
    if (o.add) s.blendMode = 'add';
    (o.high ? this.high : this.low).addChild(s);
    if (o.frames) { s.texture = o.frames[0]; s.scale.set(1); }
    s.position.set(Math.round(x), Math.round(y - (o.z ?? 0)));
    this.bits.push({ s, x, y, z: 0, vx: 0, vy: 0, vz: 0, g: 0, t: 0, life: 0.3, fade: false, drag: 0, floor: false, ...o, at: [s.scale.x, s.scale.y] });
  }

  dust(x: number, y: number, angle: number, count: number, tint = 0xcdb58a) {
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * 1.5, v = count > 1 ? 26 + Math.random() * 46 : 10;
      this.add(this.puff[0], x + (Math.random() - 0.5) * 8, y - 2, {
        vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: 10 + Math.random() * 14, drag: 5, life: count > 1 ? 0.34 + Math.random() * 0.16 : 0.26, frames: this.puff, tint, fade: true,
      });
    }
  }

  hit(x: number, y: number, angle: number, heavy: boolean, straw: boolean) {
    const set = heavy ? this.bigSparks : this.sparks;
    this.add(this.dot, x, y, { frames: set[Math.floor(Math.random() * set.length)], life: heavy ? 0.16 : 0.12, high: true, tint: 0xfff3cf });
    const colors = straw ? [0xe6c65c, 0xc99a36, 0xf4e08e, 0x9a7328] : [0xffe7a8, 0xffc36b, 0xffffff];
    for (let i = 0, n = straw ? (heavy ? 9 : 5) : heavy ? 8 : 4; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * (straw ? 2.4 : 1.5), v = (heavy ? 120 : 80) * (0.4 + Math.random());
      this.add(this.dot, x, y + 14, {
        z: 14 + Math.random() * 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: 30 + Math.random() * 70, g: 260, drag: 3, floor: true,
        life: straw ? 0.6 + Math.random() * 0.5 : 0.2 + Math.random() * 0.16, tint: colors[i % colors.length], size: straw ? 2 : heavy && i % 3 === 0 ? 3 : 2, fade: straw,
      });
    }
  }

  sweep(x: number, y: number, angle: number, scale = 1) { this.add(this.arc, x, y, { life: 0.15, rotation: angle, fade: true, high: true, scale }); }
  /** 한 바퀴 도는 칼 */
  round(x: number, y: number) { this.add(this.halo, x, y, { life: 0.2, rotation: Math.random() * 6, fade: true, high: true }); this.dust(x, y + 22, 0, 4); }
  /** 칼과 이빨이 부딪쳐 튕긴 자리 */
  parry(x: number, y: number, angle: number) {
    this.add(this.dot, x, y, { frames: this.clash[Math.floor(Math.random() * 2)], life: 0.22, high: true, tint: 0xe8f9ff });
    for (let i = 0; i < 12; i++) {
      const a = angle + Math.PI / 2 * (i % 2 ? 1 : -1) + (Math.random() - 0.5) * 1.3, v = 90 + Math.random() * 190;
      this.add(this.dot, x, y + 16, { z: 16, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: 20 + Math.random() * 90, g: 320, drag: 3, floor: true, life: 0.3 + Math.random() * 0.3, tint: i % 3 ? 0xffffff : 0xffe27a, size: i % 4 ? 2 : 3, fade: true, high: true });
    }
  }
  /** 맞은 자리에서 떠오르는 글 */
  word(x: number, y: number, text: string, color = '#ffffff', big = false) {
    const s = new Sprite(textTexture(text, color, '#1a1420', true));
    s.anchor.set(0.5, 1); s.position.set(x, y);
    // 같은 자리에 겹치지 않게 앞에 뜬 글을 밀어 올린다
    for (const f of this.floats) if (f.word && f.t < 0.5) f.y -= big ? 16 : 11;
    if (big) for (let i = 0; i < 8 && this.floats.some((f) => f.tall && f.t < 0.8 && Math.abs(f.x - x) < 70 && Math.abs(f.y - 14 - y) < 26); i++) y -= 10;
    this.float(s, x, y, big ? this.scale * 2 - 1 : this.scale - 1, big ? 1.3 : 0.75, 0, true);
  }
  private float(s: Container, x: number, y: number, px: number, life: number, vx: number, word = false, tall?: number) {
    px = Math.max(1, px); s.scale.set((px / this.scale) * 1.5); s.position.set(x, y);
    this.high.addChild(s);
    this.floats.push({ s, x, y, t: 0, vx, px, life, word, tall });
  }
  /** 번개. 꺾어 가며 도트를 찍는다 */
  bolt(x0: number, y0: number, x1: number, y1: number) {
    const long = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(long / 9)), nx = -(y1 - y0) / (long || 1), ny = (x1 - x0) / (long || 1);
    let ax = x0, ay = y0;
    for (let i = 1; i <= n; i++) {
      const off = i === n ? 0 : (Math.random() - 0.5) * 16, bx = x0 + ((x1 - x0) * i) / n + nx * off, by = y0 + ((y1 - y0) * i) / n + ny * off, l = Math.hypot(bx - ax, by - ay);
      for (const [wide, tint] of [[4, 0xffd23f], [2, 0xffffff]] as const) this.add(this.dot, (ax + bx) / 2, (ay + by) / 2, { scale: [(l + 1) / this.dot.width, wide / this.dot.height], rotation: Math.atan2(by - ay, bx - ax), life: 0.1 + Math.random() * 0.1, tint, high: true, fade: true });
      ax = bx; ay = by;
    }
    this.add(this.dot, x1, y1, { frames: this.sparks[Math.floor(Math.random() * 3)], life: 0.14, high: true, tint: 0xfff6b0 });
  }
  /** 몸에 붙은 불이 한 번 확 인다 */
  flame(x: number, y: number) { for (let i = 0; i < 6; i++) this.add(this.puff[0], x + (Math.random() - 0.5) * 16, y - Math.random() * 14, { vz: 26 + Math.random() * 22, life: 0.3 + Math.random() * 0.2, frames: this.puff, tint: [0xffd23f, 0xff8a2a, 0xe2482a][i % 3], fade: true, high: true }); }
  /** 땅이 울려 갈라진다. r 은 게임 픽셀 */
  quake(x: number, y: number, r: number) {
    this.add(this.cracks, x, y, { life: 0.9, fade: true, scale: r / 84 });
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; this.add(this.puff[0], x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.28, { vx: Math.cos(a) * 150, vy: Math.sin(a) * 100, vz: 14, drag: 4, life: 0.4, frames: this.puff, tint: 0xcdb58a, fade: true }); }
    for (let i = 0; i < 14; i++) this.add(this.dot, x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r * 0.6, { z: 2, vz: 90 + Math.random() * 90, g: 380, life: 0.55, tint: [0x6b4226, 0x8a5a34, 0xb08a5a][i % 3], size: 2 + (i % 3), floor: true, fade: true });
  }
  /** 기세가 다 찼다. 둘레에서 빛이 모여든다 */
  ready(x: number, y: number) {
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, r = 46; this.add(this.dot, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, { vx: -Math.cos(a) * 150, vy: -Math.sin(a) * 105, life: 0.3, tint: i % 3 ? 0xffd23f : 0xffffff, size: 2, fade: true, high: true }); }
  }
  /** 한칼이 지나간 자리에 걸린 줄 */
  gashAt(x0: number, y0: number, x1: number, y1: number, life: number) {
    const long = Math.hypot(x1 - x0, y1 - y0) + 110, turn = Math.atan2(y1 - y0, x1 - x0), x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    this.add(this.gash, x, y, { life, rotation: turn, high: true, scale: [long / 256, 1], to: [long / 256, 0.12], tint: 0xffffff });
  }
  /** 걸려 있던 줄이 터진다 */
  slashes(x0: number, y0: number, x1: number, y1: number) {
    const long = Math.hypot(x1 - x0, y1 - y0), turn = Math.atan2(y1 - y0, x1 - x0);
    for (const [off, lean, tint] of [[0, 0, 0xffffff], [-9, 0.1, 0xffe27a]] as const) this.add(this.gash, (x0 + x1) / 2 - Math.sin(turn) * off, (y0 + y1) / 2 + Math.cos(turn) * off, { life: 0.26, rotation: turn + lean, high: true, fade: true, scale: [(long + 150) / 256, off ? 1.4 : 2.6], to: [(long + 210) / 256, 0.1], tint });
    for (let i = 0, n = Math.min(26, Math.round(long / 9)); i < n; i++) {
      const k = i / n, side = i % 2 ? 1 : -1, v = 60 + Math.random() * 170;
      this.add(this.dot, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + 16, { z: 16, vx: -Math.sin(turn) * side * v + Math.cos(turn) * 40, vy: (Math.cos(turn) * side * v + Math.sin(turn) * 40) * 0.6, vz: 20 + Math.random() * 90, g: 300, drag: 2.5, floor: true, fade: true, high: true, life: 0.35 + Math.random() * 0.4, tint: [0xffffff, 0xffe27a, 0x9fe3ff][i % 3], size: 2 + (i % 5 ? 0 : 2) });
    }
  }
  /** 전리품이 내려앉았다. 희귀부터 둘레로 한 번 퍼진다 */
  land(x: number, y: number, tint: number, grade: number) {
    this.dust(x, y, -1.57, 2);
    if (grade > 1) this.ring(x, y - 4, tint, 4 + grade * 4, 40 + grade * 25);
  }
  ring(x: number, y: number, tint: number, count = 14, speed = 90) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.add(this.dot, x, y, { vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.7, drag: 4, life: 0.4, tint, size: 2, fade: true, high: true });
    }
  }
  /** 레벨업: 발밑에서 위로 올라가는 빛줄기 */
  rise(x: number, y: number, tints = [0x9fe3ff, 0xffffff, 0x5fb8f0], count = 26) {
    for (let i = 0; i < count; i++)
      this.add(this.dot, x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 12, { vz: 40 + Math.random() * 90, life: 0.6 + Math.random() * 0.7, tint: tints[i % tints.length], size: 1 + (i % 3), fade: true, high: true });
  }

  /** 괭이 끝에서 튀는 흙덩이 */
  dig(x: number, y: number, good: boolean) {
    for (let i = 0, n = good ? 12 : 7; i < n; i++)
      this.add(this.dot, x + (Math.random() - 0.5) * 12, y, {
        z: 2, vx: (Math.random() - 0.5) * 80, vy: (Math.random() - 0.5) * 24, vz: 50 + Math.random() * (good ? 90 : 50), g: 300, drag: 1.5, floor: true, fade: true,
        life: 0.4 + Math.random() * 0.3, tint: [0x6b4226, 0x8a5a34, 0x4f2f1b][i % 3], size: 2 + (i % 2),
      });
  }
  /** 이삭이 흔들려 날리는 지푸라기 */
  straw(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++)
      this.add(this.dot, x + (Math.random() - 0.5) * 18, y, { z: 8 + Math.random() * 8, vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 26, vz: 30 + Math.random() * 60, g: 150, drag: 2.5, floor: true, fade: true, life: 0.5 + Math.random() * 0.4, tint: [0xe6c65c, 0xc99a36, 0xf4e08e][i % 3], size: 2 });
  }
  /** 칼에서 피어오르는 빛 알갱이 */
  mote(x: number, y: number, tint: number) { this.add(this.dot, x, y, { vz: 14 + Math.random() * 16, vx: (Math.random() - 0.5) * 10, life: 0.4 + Math.random() * 0.3, tint, size: 2, fade: true, high: true }); }
  /** 모루에서 튀는 불티 */
  spark(x: number, y: number) {
    for (let i = 0; i < 5; i++) { const a = -2.6 + Math.random() * 2; this.add(this.dot, x, y + 16, { z: 16, vx: Math.cos(a) * 60, vz: 30 + Math.random() * 60, g: 260, life: 0.22 + Math.random() * 0.2, tint: i % 2 ? 0xffb03a : 0xffe7a8, size: 2, fade: true }); }
  }
  /** 날아가는 불에서 떨어지는 불티 */
  ember(x: number, y: number) { this.add(this.dot, x + (Math.random() - 0.5) * 6, y + (Math.random() - 0.5) * 6, { vz: 18, life: 0.3, tint: Math.random() < 0.5 ? 0xffb03a : 0xff6a2a, size: 2, fade: true, high: true }); }

  /** 떠오르는 숫자. 숫자마다 그림을 새로 만들면 끝이 없으니 한 글자씩 이어 붙인다 */
  number(x: number, y: number, value: number, kind: 'deal' | 'crit' | 'hurt' | 'heal' | 'gold' | 'fire' | 'bolt' | 'cut') {
    const color = { hurt: '#ff6b5a', crit: '#ffd23f', deal: '#ffffff', heal: '#8dea7a', gold: '#ffe27a', fire: '#ff9a3a', bolt: '#fff27a', cut: '#fff3cf' }[kind], c = new Container(), k = this.scale;
    let at = 0;
    for (const ch of kind === 'gold' ? `+${value}G` : String(value)) { const s = new Sprite(textTexture(ch, color, kind === 'cut' ? '#a3261a' : '#1a1420', true)); s.position.set(at, -16); at += s.texture.width - 2; c.addChild(s); }
    c.pivot.set((at + 2) / 2, 0);
    const small = kind === 'fire' || kind === 'bolt', px = kind === 'cut' ? Math.round(k * 1.5) : kind === 'crit' ? (k - 1) * 2 : small ? k - 2 : k - 1, tall = (px / k) * 13;
    // 여럿을 한 번에 베면 숫자가 겹친다. 막 뜬 것과 겹치는 자리면 그 위로 올린다
    x += (Math.random() - 0.5) * (small ? 18 : 10); y -= small ? 8 : 0;
    // 번 돈은 피해 숫자 밑에 적는다
    if (kind === 'gold') { for (const f of this.floats) if (f.tall && f.t < 0.7 && Math.abs(f.x - x) < 44 && Math.abs(f.y - y) < 30) y = Math.max(y, f.y + tall + 2); }
    else for (let i = 0; i < 9 && this.floats.some((f) => f.tall && f.t < (kind === 'cut' ? 0.7 : 0.12) && Math.abs(f.x - x) < (at * px) / k / 1.2 && Math.abs(f.y - y) < (f.tall + tall) / 2); i++) y -= tall / 2;
    this.float(c, x, y, px, kind === 'cut' ? 1 : 0.75, (Math.random() - 0.5) * (kind === 'cut' ? 6 : 16), false, kind === 'gold' ? undefined : tall);
  }

  step(dt: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.t += dt;
      if (b.t >= b.life) { b.s.destroy(); this.bits.splice(i, 1); continue; }
      const k = Math.exp(-dt * b.drag);
      b.vx *= k; b.vy *= k; b.vz -= b.g * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.floor && b.z < 0) { b.z = 0; b.vz = 0; b.vx *= 0.7; b.vy *= 0.7; }
      const q = b.t / b.life;
      if (b.to) b.s.scale.set(b.at![0] + (b.to[0] - b.at![0]) * q, b.at![1] + (b.to[1] - b.at![1]) * q);
      if (b.frames) b.s.texture = b.frames[Math.min(b.frames.length - 1, Math.floor(q * b.frames.length))];
      if (b.fade) b.s.alpha = q < 0.5 ? 1 : 2 - q * 2;
      b.s.position.set(Math.round(b.x), Math.round(b.y - b.z));
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.t += dt;
      if (f.t > f.life) { f.s.destroy({ children: true }); this.floats.splice(i, 1); continue; }
      const up = 1 - (1 - Math.min(1, f.t / 0.3)) ** 3;
      f.s.position.set(f.x + f.vx * f.t, f.y - up * 20);
      f.s.scale.set((f.px / this.scale) * (f.t < 0.06 ? 1.5 : 1));
      f.s.alpha = f.t > f.life - 0.2 ? (f.life - f.t) / 0.2 : 1;
    }
  }
}
