import { GEAR, forged, gradeOf } from '../src/content/gear';
import { angleGap, dist } from '../src/core/math';
import type { Enemy } from '../src/sim/enemy';
import { NO_INPUT, type Input, type World } from '../src/sim/world';
import { press } from './helper';

/** 어느 정도 할 줄 아는 사람처럼 논다. 튕겨내고, 구르고, 기세가 차면 한칼을 쓰고, 더 좋은 것이 나오면 갈아 낀다. blind 는 덤벼 오는 것을 못 보고 넘기는 비율 */
export function regular(w: World, kinds: string[], spots: [number, number][], skill = 0.6, blind = 0) {
  const plan = new Map<Enemy, { n: number; at: number; try: boolean; miss: boolean }>(), skip = new Map<number, number>();
  let i = 0, lastPress = -99, rolled = -99, spot = 0, trail: [number, number][] = [], stuck = 0, lx = 0, ly = 0, aimed: Enemy | undefined, since = 0, hold = 0;
  // 세계의 난수를 건드리면 사람이 하는 것과 달라진다. 봇은 따로 굴린다
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const go = (x: number, y: number, more = {}): Input => { const p = w.player, d = dist(x, y, p.x, p.y) || 1; return press({ x: (x - p.x) / d, y: (y - p.y) / d, ...more }); };
  const hit = (more = {}): Input => { lastPress = i; return press({ attackHit: true, ...more }); };

  /** 집어 든 것이 나으면 바꿔 낀다 */
  const dress = () => {
    const p = w.player, worth = (id: string) => (id ? forged(id, w.loot.plus(id)) + gradeOf(id) * 1.5 : -1);
    for (const id of p.own) { const now = p.worn[GEAR[id].slot]; if (worth(id) > worth(now) + 0.01) w.loot.wear(id); }
  };
  const walk = (x: number, y: number): Input => {
    const p = w.player;
    if (!trail.length || dist(...trail[trail.length - 1], x, y) > 2.5) trail = w.map.path(p.x, p.y, x, y);
    while (trail.length > 1 && dist(p.x, p.y, ...trail[0]) < 0.35) trail.shift();
    if (!trail.length) return NO_INPUT;
    if (dist(p.x, p.y, ...trail[0]) < 0.35) { trail = []; return NO_INPUT; }
    return go(...trail[0]);
  };

  return (): Input => {
    const p = w.player; i++;
    if (i % 60 === 0) dress();
    if (p.state === 'dead' || p.state === 'talk' || p.state === 'down') { trail = []; return NO_INPUT; }
    // 덤벼 오는 놈마다 튕길지 구를지 한 번 정한다
    let soon = 9;
    for (const e of w.enemies) {
      if (e.state !== 'windup' && e.state !== 'strike') continue;
      const d = dist(e.x, e.y, p.x, p.y), { act } = e, far = act.lunge + act.reach + 0.5;
      if (d > far || (act.shape === 'lane' && angleGap(Math.atan2(p.y - e.y, p.x - e.x), e.aim) > 0.8)) continue;
      let q = plan.get(e);
      if (!q || q.n !== e.count + e.chain * 100) plan.set(e, (q = { n: e.count + e.chain * 100, at: 0.15 + (rand() - 0.5) * 0.3, try: p.rank > 0 && act.shape !== 'shot' && rand() < skill, miss: blind > 0 && rand() < blind }));
      if (q.miss) continue;
      const left = (e.state === 'windup' ? act.windup - e.t : -e.t) + (act.lunge ? act.strike * Math.min(1, Math.max(0, (d - act.reach - 0.3) / act.lunge)) : 0);
      if (left < -0.1) continue;
      if (q.try) { soon = Math.min(soon, left); if (left <= q.at && i - lastPress > 18) { q.at = -9; return { ...hit(), ...(({ x, y }) => ({ x, y }))(go(e.x, e.y)) }; } }
      else if (left < 0.16 && p.rollCd <= 0 && i - rolled > 30) { rolled = i; const a = Math.atan2(p.y - e.y, p.x - e.x) + 1.2; return press({ x: Math.cos(a), y: Math.sin(a), rollHit: true }); }
    }
    const shot = w.shots.find((s) => !s.mine && dist(s.x, s.y, p.x, p.y) < 1.4);
    if (shot && i - lastPress > 18 && i % 3 === 0) return hit(go(shot.x, shot.y));

    const goal = w.rival.goal ?? w.field.goal, near = w.enemies.filter((e) => e.solid && e.alive && (skip.get(e.id) ?? 0) < i && (e.angry || kinds.includes(e.type)) && dist(e.x, e.y, p.x, p.y) < (goal ? 7 : 11)).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
    if (w.cut.ready && !w.cut.on && near.filter((e) => dist(e.x, e.y, p.x, p.y) < 5).reduce((n, e) => n + (e.crowned ? 5 : 1), 0) >= (hold > 600 ? 2 : 4)) { hold = 0; return press({ cutHit: true }); }
    if (w.cut.ready) hold++;
    const e = near[0];
    if (e) {
      trail = [];
      const d = dist(e.x, e.y, p.x, p.y), reach = 0.9 + e.radius;
      // 한 놈에게 너무 오래 못 닿으면 거른다. 울타리 건너편이다
      if (aimed !== e) { aimed = e; since = i; } if (d < reach + 0.6) since = i;
      stuck = d > reach && p.state === 'move' && dist(p.x, p.y, lx, ly) < 0.02 ? stuck + 1 : 0; lx = p.x; ly = p.y;
      if (stuck > 30 || i - since > 500) { stuck = 0; skip.set(e.id, i + 900); }
      const more = d < reach + 0.5 && soon > 0.42 && i - lastPress >= 9 ? { attackHit: true } : {};
      if (more.attackHit) lastPress = i;
      return d > reach ? go(e.x, e.y, more) : press(more);
    }
    if (goal?.at) return walk(...goal.at);
    if (w.rival.turf && !w.rival.turf.said) { const k = w.npcs.find((n) => n.def.id === 'kuro')!; return walk(k.x, k.y); }
    if (dist(p.x, p.y, ...spots[spot]) < 1.2 || (!trail.length && !w.map.path(p.x, p.y, ...spots[spot]).length)) spot = (spot + 1) % spots.length;
    return walk(...spots[spot]);
  };
}
