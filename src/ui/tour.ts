import { TOUR } from '../content/opening';
import type { World } from '../sim/world';
import type { View } from '../view/view';

/** 접속한 뒤 세상을 한 바퀴 보여 준다. 누르면 다음으로 넘어간다 */
export function tour(w: World, view: View, tap: () => void): Promise<void> {
  const root = document.getElementById('tour')!, p = root.querySelector('p')!, STAY = 5.2;
  const rate = w.life.rate(1);
  root.hidden = false;
  return new Promise((done) => {
    let at = -1, t = 0, before = performance.now(), live = true;
    const open = (n: number) => {
      if (n >= TOUR.length) { end(); return; }
      at = n; t = 0;
      const { see, to, text, lore } = TOUR[n];
      view.tour = { see, to, k: 0 };
      p.textContent = text(rate); p.style.animation = 'none'; void p.offsetWidth; p.style.animation = '';
      w.story.learn(lore);
    };
    const end = () => { if (!live) return; live = false; root.onclick = null; removeEventListener('keydown', key); view.tour = undefined; root.hidden = true; done(); };
    const next = () => { if (t > 0.35) { tap(); open(at + 1); } };
    const key = (e: KeyboardEvent) => { if (e.repeat) return; if (e.code === 'Escape') end(); else if (['Space', 'Enter', 'KeyE', 'KeyJ'].includes(e.code)) next(); };
    addEventListener('keydown', key);
    root.onclick = (e) => { if ((e.target as HTMLElement).closest('button')) { tap(); end(); } else next(); };
    const frame = (now: number) => {
      if (!live) return;
      t += Math.min(0.1, (now - before) / 1000); before = now;
      const k = Math.min(1, t / STAY);
      if (view.tour) view.tour.k = k * k * (3 - 2 * k);
      if (t >= STAY) open(at + 1);
      requestAnimationFrame(frame);
    };
    open(0); requestAnimationFrame(frame);
  });
}
