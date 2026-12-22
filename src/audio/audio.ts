import { clamp, dist } from '../core/math';
import { loadBytes } from '../core/assets';

type Manifest = Record<string, { file: string; seconds: number }[]>;
/** 소리마다 기본 크기. 없으면 0.7 */
const LEVEL: Record<string, number> = {
  step_grass: 0.2, step_stone: 0.22, swing: 0.4, swing_heavy: 0.55, draw: 0.3, hit: 0.75, hit_heavy: 0.95, hit_dummy: 0.7, hurt: 0.7, roll: 0.5,
  tap: 0.4, window_open: 0.6, window_close: 0.5, system: 0.5, level_up: 0.8, rat_attack: 0.5, rat_hurt: 0.5, rat_die: 0.6,
  hoe: 0.75, hoe_stone: 0.45, plant: 0.55, water: 0.3, harvest: 0.55, pickup: 0.45, coins: 0.4, coins_many: 0.55,
  rabbit_hurt: 0.5, rabbit_die: 0.55, dog_bark: 0.5, dog_hurt: 0.5, boar_grunt: 0.7, boar_charge: 0.85, boar_die: 0.9, scarecrow_laugh: 0.45, scarecrow_die: 0.6,
};
/** 구역과 시간대에 깔리는 소리 */
const AMBIENT: Record<string, Partial<Record<string, number>>> = { 아침: { amb_birds: 0.3 }, 낮: { amb_birds: 0.16, amb_wind: 0.1 }, 저녁: { amb_wind: 0.16 }, 밤: { amb_crickets: 0.22 } };

export class Audio {
  private ctx?: AudioContext;
  private out!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private turn = new Map<string, number>();
  private last = new Map<string, number>();
  private beds = new Map<string, GainNode>();
  volume = 1;
  ear = { x: 0, y: 0 };

  constructor(private list: Manifest) {}

  /** 아이폰과 아이패드는 손가락이 닿은 순간에만 소리를 켤 수 있다. 누를 때마다 불러도 된다 */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      this.ctx = new C({ latencyHint: 'interactive' });
      this.out = this.ctx.createGain();
      this.out.gain.value = this.volume;
      const squash = this.ctx.createDynamicsCompressor();
      squash.threshold.value = -10; squash.ratio.value = 5; squash.attack.value = 0.002; squash.release.value = 0.12;
      this.out.connect(squash).connect(this.ctx.destination);
      void this.decodeAll();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }
  private async decodeAll() {
    const order = Object.entries(this.list).sort(([a], [b]) => Number(a.startsWith('amb')) - Number(b.startsWith('amb')));
    for (const [, files] of order)
      await Promise.all(files.map(async ({ file }) => {
        try {
          const raw = await loadBytes(`sounds/${file}`);
          this.buffers.set(file, await new Promise((ok, no) => this.ctx!.decodeAudioData(raw, ok, no)));
        } catch (e) { console.warn('소리를 못 열었다', file, e); }
      }));
  }
  setVolume(v: number) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  play(id: string, x?: number, y?: number, gain = 1) {
    const { ctx } = this, files = this.list[id];
    if (!ctx || !files || ctx.state !== 'running' || this.volume === 0) return;
    if (ctx.currentTime - (this.last.get(id) ?? -1) < 0.03) return;
    let near = 1, pan = 0;
    if (x !== undefined && y !== undefined) {
      near = clamp(1 - (dist(x, y, this.ear.x, this.ear.y) - 2) / 11, 0, 1) ** 1.5;
      pan = clamp((x - this.ear.x) / 12, -0.7, 0.7);
      if (near <= 0.01) return;
    }
    const n = ((this.turn.get(id) ?? Math.floor(Math.random() * files.length)) + 1) % files.length, buffer = this.buffers.get(files[n].file);
    if (!buffer) return;
    this.turn.set(id, n); this.last.set(id, ctx.currentTime);
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buffer;
    s.playbackRate.value = 1 + (Math.random() * 0.16 - 0.08);
    g.gain.value = (LEVEL[id] ?? 0.7) * gain * near * 10 ** ((Math.random() * 4 - 2) / 20);
    s.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out);
    s.start();
  }

  /** 빈 글자를 주면 게임 소리가 잦아든다 */
  ambient(phase: string) {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const want = AMBIENT[phase] ?? {};
    for (const id of ['amb_birds', 'amb_wind', 'amb_crickets']) {
      let g = this.beds.get(id);
      if (!g) {
        const b = this.buffers.get(this.list[id][0].file);
        if (!b || !want[id]) continue;
        const s = ctx.createBufferSource();
        s.buffer = b; s.loop = true;
        g = ctx.createGain(); g.gain.value = 0;
        s.connect(g).connect(this.out); s.start();
        this.beds.set(id, g);
      }
      g.gain.setTargetAtTime(want[id] ?? 0, ctx.currentTime, 2.5);
    }
  }
}
