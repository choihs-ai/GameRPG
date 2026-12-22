import { describe, expect, it } from 'vitest';
import { NO_INPUT, World } from '../src/sim/world';
import { DT, hunter, put, run, tiles } from './helper';

const STAY = { exchange: 0, pay: 0, job: false };

describe('하루 벌이 (14장)', () => {
  it('보리목에서 사냥하면 레벨과 골드가 목표 근처다', () => {
    const w = new World(tiles, 21), p = w.player, plan: [string, [number, number]][] = [['sewer_rat', [9, 8]], ['horned_rabbit', [20, 53]], ['field_rat', [19, 73]], ['horned_rabbit', [44, 51]], ['stray_dog', [16, 92]]];
    const rows: string[] = [];
    let deaths = 0;
    for (let day = 1; day <= 3; day++) {
      const start = w.bagWorth();
      while (!w.over) {
        const [kind, at] = plan[p.level < 3 ? 0 : p.level < 5 ? 1 + (Math.floor(w.clock.t / 60) % 2) : p.level < 7 ? 2 + (Math.floor(w.clock.t / 60) % 2) : 2 + (Math.floor(w.clock.t / 60) % 3)];
        put(w, ...at);
        const bot = hunter(w, [kind]), until = w.clock.t + 60;
        // 옮겨 다니는 시간으로 15초를 뺀다
        run(w, 15, () => ({ ...NO_INPUT }));
        while (w.clock.t < until && !w.over) {
          if (p.points) w.spend(p.points % 3 ? '힘' : '체력');
          if (p.gold > 4200 && p.weapon.name === '목검') w.buyWeapon('철검');
          w.step(DT, bot()); deaths += w.events.filter((e) => e.t === 'dead').length; w.events = [];
        }
      }
      rows.push(`${day}일차 Lv${p.level} 골드 ${w.life.today.gold + w.bagWorth() - start} 잡은 수 ${w.life.today.kills}`);
      w.nextDay(STAY);
    }
    console.log(rows.join('\n') + `\n죽음 ${deaths}`);
    expect(p.level).toBeGreaterThanOrEqual(6); expect(p.level).toBeLessThanOrEqual(11);
  }, 40_000);
});
