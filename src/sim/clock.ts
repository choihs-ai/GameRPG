/** SPEC 1-4 의 시계 세 개. 플레이 1초 = 현실 20초 = 아스테리아 80초 */
export const SESSION = 18 * 60;
export const PHASES = ['아침', '낮', '저녁', '밤'] as const;

export class Clock {
  day = 1;
  t = 0;
  step(dt: number) {
    this.t += dt;
    // 정산 화면이 들어오기 전까지는 접속이 끝나면 다음 날 새벽으로 바로 넘어간다
    if (this.t >= SESSION) { this.t -= SESSION; this.day++; }
  }
  /** 현실 시각 (시 단위 소수) */
  get real() { return 15 + (this.t * 20) / 3600; }
  /** 아스테리아 시각 (0~24) */
  get asteria() { return (6 + (this.real - 15) * 4) % 24; }
  get phase() {
    const h = this.asteria;
    return h >= 6 && h < 10 ? '아침' : h >= 10 && h < 18 ? '낮' : h >= 18 && h < 22 ? '저녁' : '밤';
  }
}
export const hhmm = (hours: number) => {
  const m = Math.floor(hours * 60 + 1e-6);
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
};
