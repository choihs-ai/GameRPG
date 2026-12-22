import { DOWN, LEFT, RIGHT, UP, type Dir } from '../core/math';

/** 대사를 고를 때 볼 수 있는 것 */
export interface TalkContext {
  name: string; level: number; dummyHits: number; times: number;
  remembers: (tag: string) => boolean; phase: string;
}
export type Step =
  | { go: [number, number] } | { face: Dir } | { wait: number } | { swing: number };
export interface NpcDef {
  id: string; name: string; char: string; at: [number, number]; face: Dir;
  weapon?: string; pose?: [anim: string, frame: number];
  /** 되풀이하는 일. 없으면 서 있는다 */
  routine?: Step[];
  /** 다른 유저인지. 이름표 색이 다르다 */
  user?: boolean;
  talk: (c: TalkContext) => string[];
}

const cycle = (n: number, ...lines: string[][]) => lines[Math.min(n, lines.length - 1)];

export const NPCS: NpcDef[] = [
  {
    id: 'bram', name: '브람', char: 'bram', at: [46.4, 34.9], face: DOWN,
    talk: (c) => {
      if (c.times === 0) return ['처음 보는 얼굴이군. 칼은 쥘 줄 아나.', '허수아비는 비어 있다. 부러뜨려도 뭐라 안 해.'];
      if (c.dummyHits >= 6000) return ['허수아비를 바꿔 놨다. 먼젓것은 속이 다 터졌더군.', '…밥은 먹고 하나.'];
      if (c.dummyHits >= 3000) return [`${c.name}. 이름은 들었다.`, '손목은 이제 됐고 발을 봐라. 뒤꿈치가 뜬다.'];
      if (c.dummyHits >= 1000) return ['아직 안 갔군.', '요새 것들은 열 대 치고 가더군.'];
      if (c.dummyHits >= 100) return ['세 번째 칼이 크다. 크면 늦어.', '치고 나서 굴러. 가만히 서 있으면 맞는다.'];
      if (c.dummyHits > 0) return ['어깨에 힘이 들어갔어. 천천히 쳐.'];
      return ['구경만 할 거면 비켜라. 거긴 치는 자리다.'];
    },
  },
  {
    id: 'hagen', name: '하겐', char: 'hagen', at: [25, 21.75], face: DOWN, pose: ['sit', 2],
    talk: (c) => cycle(c.times,
      ['동전이면 됐네. 말은 됐고.'],
      ['또 자넨가. 이방인이 두 번 말 거는 건 처음이군.'],
      ['분수 물이 사흘째 흐려. 자네 눈에도 그렇지?']),
  },
  {
    id: 'shopkeeper', name: '잡화점 주인', char: 'shopkeeper', at: [9.3, 23.7], face: DOWN,
    talk: (c) => cycle(c.times,
      ['어서 와요. 오늘은 물건이 안 들어와서 문을 못 열었어요.', '지도책은 있는데 속이 비었어요. 그래도 사 가는 사람이 있더라고요.'],
      ['내일 다시 들러요. 마차가 늦네요.']),
  },
  {
    id: 'innkeeper', name: '여관 주인', char: 'innkeeper', at: [18.4, 23.7], face: DOWN,
    talk: (c) => cycle(c.times,
      ['「졸린 거위」에 잘 왔네. 방은 다 찼고 맥주는 남았어.', '이방인들은 밤만 되면 허수아비 얘기뿐이야. 백 번을 치면 뭐가 나온다나.'],
      ['백 번이라던 놈은 백 번 치고 욕하면서 나갔지.']),
  },
  {
    id: 'marcel', name: '마르셀', char: 'marcel', at: [21, 34.9], face: DOWN,
    talk: (c) => cycle(c.times,
      ['책을 찾나? 아니면 비를 피하러 왔나. 비는 안 오는데.', '경비대 교범이 한 권 있네. 아무도 끝까지 안 읽어. 뒤로 갈수록 같은 말만 나오거든.'],
      ['같은 말이 만 번 적혀 있으면 그건 농담이거나 진심이겠지.']),
  },
  {
    id: 'tobi', name: '토비', char: 'tobi', at: [10.8, 38.7], face: DOWN,
    talk: (c) => cycle(c.times,
      ['버릴 거면 저기 두고 가. 돈은 안 줘.', '이방인들이 아주 새 칼도 버리더라. 숫자가 하나 낮다나 뭐라나.'],
      ['주워 갈 거면 물어보고 주워. 쥐가 물어 간 건 나도 몰라.']),
  },
  {
    id: 'clerk', name: '길드 접수원', char: 'clerk', at: [47.2, 23.7], face: DOWN,
    talk: (c) => [c.level >= 10 ? '전직 상담이시죠? 접수는 다음 주에 엽니다.' : `레벨 ${c.level}이시네요. 10이 되면 다시 오세요.`, '무직으로 오래 계시는 분은 없어요. 다들 바쁘시니까요.'],
  },
  {
    id: 'guard_w', name: '경비병', char: 'guard', at: [28.6, 41], face: DOWN, weapon: 'spear',
    talk: () => ['남문 밖은 보리목 들녘이오.', '들개 떼를 쫓는 중이라 오늘은 못 나가오.'],
  },
  {
    id: 'guard_e', name: '경비병', char: 'guard', at: [32.4, 41], face: DOWN, weapon: 'spear',
    talk: () => ['북쪽 하수도에서 쥐가 올라온다던데.', '몸 풀 거면 거기가 낫소.'],
  },
  { id: 'guard_n', name: '경비병', char: 'guard', at: [29, 15.2], face: DOWN, weapon: 'spear', talk: () => ['남작님은 이방인을 안 만나시오.', '아침부터 같은 말만 하고 있소. 나도 지겹소.'] },
  { id: 'guard_m', name: '경비병', char: 'guard', at: [32, 15.2], face: DOWN, weapon: 'spear', talk: () => ['여기선 칼을 뽑지 마시오. 결투할 때 말고는.'] },

  {
    id: 'u_dummy', name: '칼만판다', char: 'user_3', at: [50.9, 37.7], face: LEFT, weapon: 'sword_wood', user: true,
    routine: [
      { go: [50.8, 37.75] }, { face: LEFT }, { swing: 10 }, { wait: 2.5 }, { face: DOWN }, { wait: 1.5 },
      { go: [52.4, 39.6] }, { go: [39.4, 39.6] }, { go: [39.2, 36.4] }, { go: [30.5, 36.4] }, { go: [30.5, 29] }, { wait: 14 },
      { go: [30.5, 36.4] }, { go: [39.2, 36.4] }, { go: [39.4, 39.6] }, { go: [52.4, 39.6] },
    ],
    talk: () => ['말 걸지 마요 세고 있었는데', '아 몇 번이었지'],
  },
  {
    id: 'u_walk1', name: '포션두개만', char: 'user_1', at: [12, 24.6], face: RIGHT, user: true,
    routine: [{ go: [28, 24.7] }, { go: [28.8, 23.3] }, { go: [32.2, 23.3] }, { go: [33, 24.7] }, { go: [50, 24.7] }, { wait: 5 }, { go: [34.5, 24.7] }, { go: [33.6, 27.6] }, { go: [27.4, 27.6] }, { go: [26.6, 24.7] }, { go: [11, 24.7] }, { wait: 6 }],
    talk: () => ['잡화점 언제 열어요?', 'npc한테 물어봐도 똑같은 말만 함'],
  },
  {
    id: 'u_walk2', name: '새벽반장', char: 'user_4', at: [30.2, 34], face: DOWN, weapon: 'sword_iron', user: true,
    routine: [{ go: [30.2, 40] }, { wait: 4 }, { go: [30.2, 29.5] }, { go: [28.6, 27.4] }, { go: [28.6, 19.5] }, { go: [30.5, 17.5] }, { wait: 5 }, { go: [34.4, 19.5] }, { go: [34.4, 27.4] }, { go: [30.2, 29.5] }],
    talk: () => ['남문 막힌 거 실화임?', '오픈 첫날인데 사냥터를 막네'],
  },
  {
    id: 'u_fountain', name: '감자수프', char: 'user_2', at: [32.4, 26.7], face: LEFT, user: true, pose: ['sit', 1],
    talk: () => ['저 지금 두 시간째 앉아 있는데요', '바람이 진짜 불어요. 신기하지 않아요?'],
  },
  {
    id: 'u_board', name: '무과금전사', char: 'user_6', at: [27.9, 21.4], face: UP, user: true,
    talk: () => ['파티 구하는 글이 없네', '쥐 잡을 사람 있으면 귓 주세요'],
  },
];
