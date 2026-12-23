/** SPEC 5-3, 5-5, 5-6 의 공식 */
export const STATS = ['힘', '민첩', '체력', '지능', '행운'] as const;
export type Stat = (typeof STATS)[number];
export type Stats = Record<Stat, number>;

export const newStats = (): Stats => ({ 힘: 5, 민첩: 5, 체력: 5, 지능: 5, 행운: 5 });
export const maxHp = (s: Stats, lv: number) => 80 + s.체력 * 12 + lv * 8;
export const maxMp = (s: Stats, lv: number) => 30 + s.지능 * 6 + lv * 2;
export const attackPower = (s: Stats, weapon: number) => weapon * (1 + s.힘 * 0.02);
export const defense = (s: Stats) => s.체력 * 0.5;
export const taken = (raw: number, def: number) => (raw * 100) / (100 + def);
export const critRate = (s: Stats) => Math.min(0.4, 0.05 + s.행운 * 0.002);
export const moveSpeed = (s: Stats) => Math.min(5.9, 4.5 * (1 + s.민첩 * 0.003));
/** 시작값 5 를 기준으로 그 위 점수만 빨라진다. 10-3 의 콤보 시간이 시작 능력치의 값이라서 */
export const attackSpeed = (s: Stats) => 1 + Math.max(0, s.민첩 - 5) * 0.004;
export const rollCooldown = (s: Stats) => 0.7 * (1 - Math.min(0.3, Math.max(0, s.민첩 - 5) * 0.003));
export const needExp = (lv: number) => Math.round(40 * lv ** 1.8);
/** 적이 5레벨 이상 높을 때 [주는 피해, 받는 피해] 배율 */
export const levelGap = (mine: number, enemy: number): [number, number] => (enemy - mine >= 5 ? [0.7, 1.3] : [1, 1]);
/** 나보다 약한 것에게서 얻는 경험치의 배율. 두 레벨 아래부터 준다 */
export const expGap = (mine: number, enemy: number) => Math.max(0.2, Math.min(1, 1 - (mine - enemy - 1) * 0.16));
export const JOBLESS_CAP = 20, LEVEL_CAP = 30;
