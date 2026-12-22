/** SPEC 10-3, 13장. 거리는 타일, 시간은 초 */
export interface EnemyKind {
  name: string; sheet: string; level: [number, number]; hp: number; damage: number; exp: number;
  speed: number; walk: number; radius: number; sight: number; leash: number;
  windup: number; strike: number; lunge: number; reach: number; rest: [number, number];
  /** 넉백 배수. 소형 1, 중형 0.4, 대형과 보스 0 */
  light: number;
  sound: { attack: string; hurt: string; die: string };
}
export const ENEMIES: Record<string, EnemyKind> = {
  sewer_rat: {
    name: '하수도 쥐', sheet: 'sewer_rat', level: [1, 3], hp: 30, damage: 9, exp: 7,
    speed: 3.3, walk: 1.1, radius: 0.42, sight: 5.5, leash: 11,
    windup: 0.45, strike: 0.2, lunge: 1.7, reach: 0.62, rest: [0.7, 1.4], light: 1,
    sound: { attack: 'rat_attack', hurt: 'rat_hurt', die: 'rat_die' },
  },
};
