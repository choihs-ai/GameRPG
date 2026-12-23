/** 가방에 드는 것. price 는 잡화점이 쳐주는 값(G) */
export interface Item { name: string; price: number; note: string; food?: Buff }
/** 먹으면 걸리는 효과. 값은 배율이나 초당 비율 */
export interface Buff { seconds: number; hp?: number; defense?: number; attack?: number; regen?: number }

const item = (name: string, price: number, note: string, food?: Buff): Item => ({ name, price, note, food });
export const ITEMS: Record<string, Item> = Object.fromEntries([
  item('쥐 꼬리', 3, '잡화점에서 아주 싸게 산다.'),
  item('토끼 뿔', 30, '단추나 장신구를 만드는 데 쓴다.'),
  item('밭쥐 꼬리', 16, '밭쥐를 잡은 증거로 농가에서 값을 쳐준다.'),
  item('들개 가죽', 50, '질겨서 장갑이나 가방을 만드는 데 쓴다.'),
  item('타다 만 짚', 70, '밤에 움직이던 허수아비에서 나왔다. 약초꾼들이 산다.'),
  item('멧돼지 엄니', 900, '크고 단단하다. 비싸게 팔린다.'),
  item('볶은 보리', 110, '먹으면 3분 동안 최대 HP +15%.', { seconds: 180, hp: 0.15 }),
  item('삶은 콩', 170, '먹으면 3분 동안 방어력 +15.', { seconds: 180, defense: 15 }),
  item('매운 고추', 190, '먹으면 3분 동안 공격력 +12%.', { seconds: 180, attack: 0.12 }),
  item('찐 호박', 320, '먹으면 3분 동안 HP가 초당 1% 회복.', { seconds: 180, regen: 0.01 }),
].map((i) => [i.name, i]));

/** 만묘농이 제 밭에 심는 것 (8-4). days 는 자라는 데 걸리는 현실 날 */
export interface Crop { name: string; seed: number; days: number; gives: string; art: [name: string, frame: number][] }
export const CROPS: Record<string, Crop> = {
  보리: { name: '보리', seed: 15, days: 1, gives: '볶은 보리', art: [['sprout_1', 0], ['wheat', 0]] },
  콩: { name: '콩', seed: 25, days: 2, gives: '삶은 콩', art: [['crop_eggplant', 0], ['crop_eggplant', 1], ['crop_eggplant', 4]] },
  고추: { name: '고추', seed: 30, days: 2, gives: '매운 고추', art: [['crop_pepper', 0], ['crop_pepper', 1], ['crop_pepper', 3]] },
  호박: { name: '호박', seed: 45, days: 3, gives: '찐 호박', art: [['crop_pumpkin', 0], ['crop_pumpkin', 1], ['crop_pumpkin', 2], ['crop_pumpkin', 4]] },
};
/** 한 이랑에서 거두는 양과 농가가 하루에 내주는 씨앗 */
export const YIELD = 3, SEEDS_A_DAY = 10;
