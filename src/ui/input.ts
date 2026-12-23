import { clamp } from '../core/math';
import type { Input } from '../sim/world';

const $ = (id: string) => document.getElementById(id)!;
const REACH = 52;

/** 터치와 키보드를 규칙이 아는 입력 하나로 모은다 */
export class Controls {
  private keys = new Set<string>();
  private stick = { id: -1, x: 0, y: 0, cx: 0, cy: 0 };
  private held = false; private attackHit = false; private rollHit = false; private cutHit = false;
  onTalk = () => {}; onSkill = () => {}; onWear = () => {}; onStatus = () => {}; onAny = () => {};
  /** 대화창이나 상태창이 떠 있는지. 그동안은 싸움 입력을 받지 않는다 */
  blocked = false;

  constructor() {
    // 사파리의 확대, 끌어서 새로고침, 길게 눌러 고르기를 막는다. 상태창 안 스크롤만 남긴다
    document.addEventListener('touchmove', (e) => { if (!(e.target as Element).closest?.('#page,.scroll,textarea')) e.preventDefault(); }, { passive: false });
    for (const t of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(t, (e) => e.preventDefault());

    const zone = $('stickzone'), stick = $('stick'), knob = stick.firstElementChild as HTMLElement, s = this.stick;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== s.id) return;
      let dx = e.clientX - s.cx, dy = e.clientY - s.cy;
      const d = Math.hypot(dx, dy);
      // 손가락이 멀리 가면 스틱 중심이 따라온다. 방향을 뒤집을 때 되돌아올 거리가 짧아진다
      if (d > REACH) { s.cx += dx * (1 - REACH / d); s.cy += dy * (1 - REACH / d); dx *= REACH / d; dy *= REACH / d; this.place(stick); }
      s.x = clamp(dx / REACH, -1, 1); s.y = clamp(dy / REACH, -1, 1);
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== -1) return;
      s.id = e.pointerId; s.cx = e.clientX; s.cy = e.clientY; s.x = s.y = 0;
      zone.setPointerCapture(e.pointerId);
      stick.classList.add('on'); this.place(stick); this.touched();
    });
    zone.addEventListener('pointermove', move);
    const drop = (e: PointerEvent) => {
      if (e.pointerId !== s.id) return;
      s.id = -1; s.x = s.y = 0;
      stick.classList.remove('on'); stick.removeAttribute('style'); knob.style.transform = '';
    };
    zone.addEventListener('pointerup', drop); zone.addEventListener('pointercancel', drop);

    const pad = (id: string, down: () => void, up = () => {}) => {
      const b = $(id);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); this.touched(e); down(); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); up(); });
    };
    pad('attack', () => { this.held = true; this.attackHit = true; }, () => { this.held = false; });
    pad('roll', () => { this.rollHit = true; });
    pad('talk', () => this.onTalk());
    pad('till', () => this.onSkill());
    pad('cut', () => { this.cutHit = true; });
    pad('open', () => this.onStatus());

    addEventListener('keydown', (e) => {
      if (/INPUT|TEXTAREA/.test((e.target as Element).tagName)) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (/^(Key[WASDJKECUF]|Arrow)/.test(e.code)) document.body.classList.add('keys');
      this.onAny();
      if (e.code === 'KeyJ') this.attackHit = true;
      if (e.code === 'KeyK' || e.code === 'Space') this.rollHit = true;
      if (e.code === 'KeyE') this.onTalk();
      if (e.code === 'KeyU') { this.cutHit = true; this.onSkill(); }
      if (e.code === 'KeyF') this.onWear();
      if (e.code === 'KeyC' || e.code === 'Escape') this.onStatus();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
  }

  private place(stick: HTMLElement) { stick.style.left = `${this.stick.cx}px`; stick.style.top = `${this.stick.cy}px`; stick.style.bottom = 'auto'; stick.style.margin = '-64px 0 0 -64px'; }
  private touched(e?: PointerEvent) { if (!e || e.pointerType !== 'mouse') document.body.classList.remove('keys'); this.onAny(); }
  release() { this.keys.clear(); this.held = false; }

  /** 이번 프레임의 입력을 꺼낸다. 새로 누른 표시는 한 번만 나간다 */
  read(): Input {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    if (this.stick.id !== -1) ({ x, y } = this.stick);
    const out: Input = this.blocked ? { x: 0, y: 0, attack: false, attackHit: false, rollHit: false } : { x, y, attack: this.held || k('KeyJ') === 1, attackHit: this.attackHit, rollHit: this.rollHit, cutHit: this.cutHit };
    this.attackHit = this.rollHit = this.cutHit = false;
    return out;
  }
}
