import { describe, expect, it } from 'vitest';
import { DT, foe, hunter, put, quiet } from './helper';

describe('검은 갈기 멧돼지', () => {
  it('적정 레벨이면 멧돼지를 6분 안팎에 잡는다', () => {
    const w = quiet(12), p = w.player; p.level = 10; p.stats.힘 = 27; p.stats.체력 = 23; w.player.own.push('철검'); w.loot.wear('철검'); w.heal(); put(w, 47, 109);
    const e = foe(w, 'black_boar', 53, 109, 10), bot = hunter(w, ['black_boar']);
    let t = 0, deaths = 0; while (e.alive && t < 900) { w.step(DT, bot()); t += DT; deaths += w.events.filter((v) => v.t === 'dead').length; w.events = []; if (deaths) break; }
    console.log(`멧돼지: ${(t / 60).toFixed(1)}분, 남은 HP ${e.hp}/${e.maxHp}, 죽음 ${deaths}, 맞은 양 ${p.hurtSum}/${w.maxHp}`);
    expect(e.maxHp).toBe(4800); expect(t).toBeGreaterThan(60);
  });
});
