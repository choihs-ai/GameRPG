import { Rng } from '../core/math';

/** SPEC 1-3, 14장의 현실 돈. 값은 전부 원 */
export const LIVING = 11_000, RENT = 480_000, RENT_DAY = 25, JOB_PAY = 60_000, FEE = 0.12, BASE_RATE = 2800;
/** 다음 날 알바 자리가 나는 날. 다섯 번이다 */
export const JOB_OFFERS = [2, 7, 12, 18, 23];

/** 접속 첫날은 월요일이다 */
export const weekday = (day: number) => '월화수목금토일'[(day - 1) % 7];
/** 접속 첫날이 3월 1일이다 */
export function dateOf(day: number) {
  const len = [31, 30, 31, 30, 31];
  let m = 0, d = day;
  while (d > len[m % 5]) { d -= len[m % 5]; m++; }
  return { m: 3 + m, d };
}

/** 하루가 끝났을 때 굳는 숫자. 정산 화면을 닫기 전에 창을 꺼도 다시 뜬다 */
export interface Report {
  day: number; gold: number; lost: number; dug: number; kills: number;
  /** 정산 전 잔고 */
  before: number;
  /** 어제 환전해서 오늘 들어온 돈 */
  deposit: number; wage: number; rent: number;
}
export interface Picks { exchange: number; pay: number; job: boolean; /** 거래소에 내놓는 장비. 같은 것을 여럿 내놓으면 여러 번 적는다 */ sell?: string[] }

export class Life {
  won = 74_000; owed = 960_000;
  /** 내일 오전에 들어올 환전금 */
  coming = 0;
  /** 오늘 아침 들어온 환전금 */
  arrived = 0;
  jobToday = false; jobsDone = 0;
  /** 직업을 얻은 날. 0 이면 아직 */
  jobDay = 0;
  /** 멧돼지 현상금. due 면 농가 주인에게 가서 받는다 */
  bounty: '' | 'due' | 'paid' = '';
  paid = 0;
  /** 어젯밤 집주인에게 보낸 돈 */
  lastPay = 0;
  today = { gold: 0, lost: 0, dug: 0, kills: 0 };
  report?: Report;
  /** 이야기를 듣거나 들여다봐서 알게 된 것 */
  lore: string[] = [];

  constructor(public seed = 1) {}

  /** 그날의 1,000G 시세. 어제 값에서 조금씩 걸어가되 ±40% 를 안 넘는다 (1-3) */
  rate(day: number) {
    const r = new Rng(this.seed * 7919 + 17);
    let k = 0;
    for (let d = 1; d <= day; d++) k = Math.max(-0.4, Math.min(0.4, k * 0.82 + r.range(-0.17, 0.17)));
    return Math.round((BASE_RATE * (1 + k)) / 10) * 10;
  }
  /** 골드를 팔면 손에 들어오는 돈 */
  worth(gold: number, day: number) { return Math.floor((gold / 1000) * this.rate(day) * (1 - FEE)); }

  /** 접속이 끝나는 순간 한 번만 셈한다 */
  close(day: number): Report {
    if (this.report) return this.report;
    const wage = this.jobToday ? JOB_PAY : 0, rent = dateOf(day).d === RENT_DAY ? RENT : 0;
    this.report = { day, ...this.today, before: this.won, deposit: this.arrived, wage, rent };
    this.won += wage - LIVING; this.owed += rent;
    if (this.jobToday) this.jobsDone++;
    return this.report;
  }
  /** 정산 화면에서 고른 것을 굳히고 다음 날로. goods 는 내놓은 장비의 시세를 더한 것. 쓴 골드를 돌려준다 */
  leave(gold: number, picks: Picks, goods = 0): number {
    const day = this.report!.day, sold = Math.floor(gold * picks.exchange), pay = Math.max(0, Math.min(picks.pay, this.owed, this.won));
    this.won -= pay; this.owed -= pay; this.paid += pay; this.lastPay = pay;
    this.coming = this.worth(sold + goods, day);
    this.jobToday = picks.job;
    this.report = undefined;
    this.today = { gold: 0, lost: 0, dug: 0, kills: 0 };
    this.arrived = this.coming; this.won += this.coming; this.coming = 0;
    return sold;
  }
  /** 월세 날까지 남은 날 */
  untilRent(day: number) { let n = 0; while (dateOf(day + n).d !== RENT_DAY) n++; return n; }
}
