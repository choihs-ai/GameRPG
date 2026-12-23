import { DOWN, LEFT, RIGHT, UP, type Dir } from '../core/math';
import { A_DAY } from '../sim/farm';
import type { Speech } from '../sim/speech';
import type { World } from '../sim/world';
import { GEAR } from './gear';
import { ITEMS } from './items';
import { NEED } from './opening';

/** 대사를 고를 때 볼 수 있는 것 */
export interface TalkContext {
  name: string; level: number; dummyHits: number; times: number;
  remembers: (tag: string) => boolean; remember: (tag: string) => void; phase: string; w: World;
}
export type Step =
  | { go: [number, number] } | { face: Dir } | { wait: number } | { swing: number };
export interface NpcDef {
  id: string; name: string; char: string; at: [number, number]; face: Dir;
  weapon?: string; pose?: [anim: string, frame: number];
  /** 되풀이하는 일. 없으면 서 있는다 */
  routine?: Step[];
  /** 시간대마다 다른 일 (3-2). 없는 시간대는 routine 을 따른다 */
  hours?: Partial<Record<string, Step[]>>;
  /** 다른 유저인지. 이름표 색이 다르다 */
  user?: boolean;
  /** 이 플레이 시각에 접속을 끊는다 */
  leaves?: { at: number; say: string };
  /** 가까이 가면 들리는 혼잣말 */
  mutters?: (w: World) => string[];
  talk: (c: TalkContext) => string[] | Speech;
}

const cycle = (n: number, ...lines: string[][]) => lines[Math.min(n, lines.length - 1)];
/** 끝까지 가면 처음 것은 빼고 되풀이한다 */
const again = (n: number, ...lines: string[][]) => (n < lines.length ? lines[n] : lines[1 + ((n - 1) % (lines.length - 1))]);

/** 잡화점: 재료를 팔고 철검을 산다 */
function shop({ w, times }: TalkContext): Speech {
  const p = w.player, sum = w.bagWorth(false), price = GEAR.철검.price!;
  const known = w.story.stage === 'after' && p.job === '무초검' && !w.story.sold;
  const hello = known ? ['남문 그 사람 맞죠? 들개 가죽 들고 있는 거 보니까 맞네.', '사람은 놀라워도 값은 똑같이 쳐 줄게요.'] : times === 0 ? ['어서 와요. 이제야 마차가 왔네요.', '지도책은 있는데 속이 비었어요. 그래도 사 가는 사람이 있더라고요.'] : ['또 왔네요. 뭐 가져왔어요?'];
  return {
    lines: hello,
    choices: [
      ...(sum ? [{ label: `재료를 판다 ${sum.toLocaleString()}G`, pick: (): Speech => {
        for (const [k, n] of Object.entries(p.bag)) if (!ITEMS[k].food) w.takeItem(k, n);
        w.gainGold(sum, p.x, p.y, 'coins_many'); w.story.sold = true;
        w.message(`[오늘 시세로 ${w.life.worth(sum, w.clock.day).toLocaleString()}원어치입니다.]`);
        return { lines: ['세어 볼게요. 맞네요. 여기 있어요.'] };
      } }] : []),
      ...(p.own.includes('철검') ? [] : [{ label: `철검을 산다 ${price.toLocaleString()}G`, pick: (): Speech => (w.buy('철검') ? { lines: ['그 값이면 싸게 가져가는 거예요. 물 닿으면 닦아 줘요.'] } : { lines: ['골드가 모자라네요. 칼은 안 도망가니까 천천히 와요.'] }) }]),
      { label: '그냥 간다', pick: () => {} },
    ],
  };
}

/** 농가 주인. 열 이랑씩 밭 갈기를 맡긴다. 더 하겠다면 그날 또 맡긴다 (8-4) */
function farmOwner({ w, times }: TalkContext): Speech | string[] {
  const { farm } = w, { job } = w.player;
  if (w.work.waiting) return { ...w.work.offer(), system: false, lines: ['서른 이랑일세. 괭이를 아예 주기로 했지.', '…땅이 자네 손을 알아보는구먼.'] };
  if (farm.mine) return again(farm.strips.some((s) => s.crop) ? times + 1 : times,
    ['괭이도 밭도 자네가 가지게. 나는 늙어서 이걸 다 못 해.', '씨앗은 하루 열 자루까지 내주지. 값은 받네.'],
    ['보리는 하루, 콩하고 고추는 이틀, 호박은 사흘일세.', '거둔 줄은 다시 갈아야 하네. 땅도 숨을 쉬어야지.'],
    ['이방인이 거둔 건 맛이 다르다더군. 읍내에서도 찾네.']);
  if (farm.quest) return [`풀이 난 줄이 안 간 줄이야. ${A_DAY - farm.today}줄 남았네.`];
  const n = farm.total;
  const ask = job !== '무직' && n > 0 ? ['칼 쥔 손으로 괭이도 잡는구먼.', '값은 똑같네. 한 이랑에 동전 세 닢.']
    : n === 0 ? ['밭 갈 사람을 찾네. 한 이랑에 동전 세 닢일세.', '괭이는 여기 있는 걸 쓰게. 좀 녹슬었어.']
    : n < 10 ? ['또 왔나. 한 줄 갈고 안 올 줄 알았네.', '하던 데부터 하면 되네.']
    : n < 20 ? ['열 이랑을 다 간 이방인은 자네가 처음일세.', '서른 이랑만 갈아 주면 이 괭이를 아예 주지.']
    : ['농담 같은가? 나는 농담을 못 하네.', '열 줄 남았구먼. 하겠나?'];
  return {
    lines: ask,
    choices: [
      { label: '밭을 간다', pick: (): Speech => {
        farm.take();
        w.message(`[퀘스트 「밭 갈기」를 받았습니다. ${farm.today} / ${A_DAY}]`, 'gain');
        return { lines: [n === 0 ? '저기 풀이 난 줄 끝에 서게. 거기서부터 쭉 갈면 되네.' : '풀이 난 줄부터 하게.'] };
      } },
      { label: '다음에 온다', pick: () => {} },
    ],
  };
}

/** 참깨여사. 첫날 괭이 잡는 법을 가르쳐 준다 (1-5) */
function sesame({ w, times, remembers, remember }: TalkContext): Speech | string[] {
  if (!w.farm.taught && remembers('가르치러 옴')) {
    w.farm.taught = true; remember('괭이를 가르쳐 줌');
    return { end: () => w.message('[막대가 밝은 칸에 들어왔을 때 누르면 점점 빨라집니다.]'), lines: [
      '팔로 콕콕 찍지 말고 괭이를 끝까지 들어야지.', '그라고 떨어질 때 딱 맞차가 힘을 주는 기라. 자, 해 봐라.',
      ['옥수수아재', '여보 모르는 학생한테 와 그라노'], '보고 있으니까 내 허리가 다 아파가 그란다.',
    ] };
  }
  return again(Math.max(0, times - (remembers('괭이를 가르쳐 줌') ? 1 : 0)),
    ['학생도 농사 지으러 왔나? 요새 젊은 사람이 기특하네.', '우리는 밖에서도 농사짓는다. 여는 벌레가 없어가 좋다.'],
    ['우리 아들도 요새 취업 준비하느라 고생한다 아이가.', '밥 묵었나 물어보면 맨날 묵었다 칸다. 안 묵은 거 다 안다.'],
    ['이름은 참깨로 해 놨는데 여는 참깨 씨가 없다 카네.', '그래가 고추 심었다.'],
    ['학생은 손이 야무지네.', '우리 아들은 밭에 데꼬 가면 그늘부터 찾았다.'],
    ['허리 피고 해라. 젊을 때 애끼야 된다.']);
}
function corn({ w, times }: TalkContext): Speech | string[] {
  if (w.clock.t > 900) return ['아홉 시 되면 나는 나가 봐야 된다.', '아들 전화 올 시간이라.'];
  return again(times,
    ['옥수수는 간격이 생명이다. 붙여 심으면 서로 싸운다.', '여보 학생이 말 거는데 이거 어데 누르노ㅓ'],
    ['진짜 밭은 고라니가 반은 묵는다.', '여는 멧돼지가 있다 카더라. 남쪽 개울 건너는 가지 마라.'],
    ['레벨은 안 올린다. 다섯이면 됐다.', '옥수수가 안 물어보더라. 니 렙 몇이냐고.'],
    ['학생은 뭐 하러 이래 밭을 가노. 동전 세 닢 받아가 뭐 한다고.', '…하기사 나도 재밌어서 한다.']);
}

export const NPCS: NpcDef[] = [
  {
    id: 'bram', name: '브람', char: 'bram', at: [46.4, 34.9], face: DOWN,
    talk: (c) => {
      const { job, rank } = c.w.player;
      if (job === '무초검') return rank >= 10 ? ['…이제 그건 기본 공격이 아니군. 그냥 검이다.'] : rank >= 5 ? ['…그건 나도 못 하는 거다.', '어디서 배웠냐고 물으면 나한테 배웠다고 하지 마라. 나는 그런 거 안 가르쳤다.'] : rank >= 3 ? ['칼끝이 길어졌군. 팔이 길어진 게 아니야.', '발은 아직 멀었다.'] : ['허수아비 말고 산 것을 베라. 벤 만큼 는다.', '튕길 때는 기다려. 급한 놈이 먼저 진다.'];
      if (job === '만묘농') return ['손에 흙이 묻었군. 나쁘지 않다.', '땅이나 칼이나 같은 짓을 오래 하는 일이지.'];
      if (c.times === 0) return ['처음 보는 얼굴이군. 칼은 쥘 줄 아나.', '허수아비는 비어 있다. 부러뜨려도 뭐라 안 해.'];
      return cycle(c.dummyHits ? c.times - 1 : 9, ['어깨에 힘이 들어갔어. 천천히 쳐.'], ['세 번째 칼이 크다. 크면 늦어.', '치고 나서 굴러. 가만히 서 있으면 맞는다.'], [`${NEED - Math.min(NEED - 1, c.dummyHits)}번 남았다.`]);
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
    talk: shop,
  },
  {
    id: 'innkeeper', name: '여관 주인', char: 'innkeeper', at: [18.4, 23.7], face: DOWN,
    talk: (c) => (c.w.story.stage === 'after' && c.w.player.job === '무초검' && !c.remembers('남문 얘기') ? (c.remember('남문 얘기'), ['남문에서 이방인 하나가 들개를 다 잡았다지. 아침에는 누워 있던 사람이.', '허수아비를 하루 종일 쳤다던데. 백 번이면 된다던 놈들은 뭐가 되나.']) : cycle(c.times,
      ['「졸린 거위」에 잘 왔네. 방은 다 찼고 맥주는 남았어.', '이방인들은 밤만 되면 허수아비 얘기뿐이야. 백 번을 치면 뭐가 나온다나.'],
      ['백 번이라던 놈은 백 번 치고 욕하면서 나갔지.'],
      ['어제는 보리목 다녀온 이방인들이 한참 떠들더군.', '밭 갈기는 시간 낭비래. 동전 세 닢 주더라고.'],
      ['검은 갈기 멧돼지 얘기는 들었나. 농가들이 그놈 때문에 남쪽 밭을 버렸다네.'])),
  },
  {
    id: 'marcel', name: '마르셀', char: 'marcel', at: [21, 34.9], face: DOWN,
    talk: (c) => cycle(c.times,
      ['책을 찾나? 아니면 비를 피하러 왔나. 비는 안 오는데.', '경비대 교범이 한 권 있네. 아무도 끝까지 안 읽어. 뒤로 갈수록 같은 말만 나오거든.'],
      ['같은 말이 삼백 번 적혀 있으면 그건 농담이거나 진심이겠지.'],
      ['『로엔 농사력』이라는 책일세. 농부가 쓴 거라 글씨가 엉망이야.', '서른 이랑을 간 손에 땅이 답한다. 여기만 밑줄이 그어져 있어.']),
  },
  {
    id: 'tobi', name: '토비', char: 'tobi', at: [10.8, 38.7], face: DOWN,
    talk: (c) => cycle(c.times,
      ['버릴 거면 저기 두고 가. 돈은 안 줘.', '이방인들이 아주 새 칼도 버리더라. 숫자가 하나 낮다나 뭐라나.'],
      ['주워 갈 거면 물어보고 주워. 쥐가 물어 간 건 나도 몰라.']),
  },
  {
    id: 'clerk', name: '길드 접수원', char: 'clerk', at: [47.2, 23.7], face: DOWN,
    talk: (c) => (c.w.player.job !== '무직' ? ['직업이 이미 있으신 걸로 나오는데요. 이름 칸이 비어 있어요.', '…제가 잘못 본 걸로 할게요. 서류가 귀찮아서요.'] : [c.level >= 10 ? '전직 상담이시죠? 접수는 다음 주에 엽니다.' : `레벨 ${c.level}이시네요. 10이 되면 다시 오세요.`, '무직으로 오래 계시는 분은 없어요. 다들 바쁘시니까요.']),
  },
  {
    id: 'guard_w', name: '경비병', char: 'guard', at: [28.6, 41], face: DOWN, weapon: 'spear',
    talk: (c) => (c.phase === '밤' ? ['밤에는 밀밭에 들어가지 마시오.', '허수아비가 걸어 다닌다는 신고가 있소. 농담이 아니오.'] : c.level < 3 ? ['남문 밖은 보리목 들녘이오.', '개울 건너까지는 가지 마시오. 들개가 떼로 다니오.'] : ['보리목 들녘으로 나가는 길이오.', '토끼라고 얕보지 마시오. 뿔에 받힌 이방인이 오늘만 셋이오.']),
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
    talk: (c) => cycle(c.times, ['골드 환전은 로그아웃하고 폰으로 하는 거예요', '저도 그거 찾느라 거래소 앞에서 한 시간 서 있었음'], ['잡화점에서 재료 사 줘요', '쥐 꼬리는 3골드. 줍는 시간이 더 아까움']),
  },
  {
    id: 'u_walk2', name: '새벽반장', char: 'user_4', at: [30.2, 34], face: DOWN, weapon: 'sword_iron', user: true,
    routine: [{ go: [30.2, 40] }, { wait: 4 }, { go: [30.2, 29.5] }, { go: [28.6, 27.4] }, { go: [28.6, 19.5] }, { go: [30.5, 17.5] }, { wait: 5 }, { go: [34.4, 19.5] }, { go: [34.4, 27.4] }, { go: [30.2, 29.5] }],
    talk: (c) => cycle(c.times, ['남문 이제 열렸어요', '보리목 토끼가 제일 짭짤함. 들개는 혼자 가면 죽음'], ['밭 갈기 퀘 받지 마세요', '한 이랑에 3골드 줌. 3만 골드 아니고 3골드']),
  },
  {
    id: 'u_fountain', name: '감자수프', char: 'user_2', at: [32.4, 26.7], face: LEFT, user: true, pose: ['sit', 1],
    talk: () => ['저 지금 두 시간째 앉아 있는데요', '바람이 진짜 불어요. 신기하지 않아요?'],
  },
  {
    id: 'u_board', name: '무과금전사', char: 'user_6', at: [27.9, 21.4], face: UP, user: true,
    talk: () => ['파티 구하는 글이 없네', '쥐 잡을 사람 있으면 귓 주세요'],
  },

  // ---- 보리목 들녘 ----
  {
    id: 'farmer', name: '농가 주인', char: 'farmer', at: [63.4, 60.7], face: DOWN,
    routine: [{ go: [63.4, 60.7] }, { face: DOWN }, { wait: 26 }, { go: [70, 60.7] }, { face: DOWN }, { wait: 12 }],
    hours: { 밤: [{ go: [68.4, 59] }, { face: DOWN }, { wait: 900 }] },
    mutters: (w) => (w.farm.mine ? ['잘도 가는구먼.', '저 밭이 저렇게 넓었나.'] : w.farm.today ? ['허리는 괜찮은가.', '이쪽 줄이 곧구먼.'] : ['요새 이방인들은 한 이랑 갈고 가더라.', '풀은 하루도 안 쉬는구먼.']),
    talk: farmOwner,
  },
  {
    id: 'corn', name: '옥수수아재', char: 'corn_uncle', at: [55.2, 68.2], face: LEFT, weapon: 'hoe', user: true,
    routine: [{ go: [55.2, 68.2] }, { face: LEFT }, { swing: 6 }, { wait: 5 }, { go: [55.2, 69.6] }, { face: LEFT }, { swing: 5 }, { wait: 4 }, { go: [56.6, 70.4] }, { face: RIGHT }, { wait: 7 }],
    leaves: { at: 1056, say: '아들 전화 올 시간이라 먼저 드간데이' },
    mutters: (w) => (w.clock.t > 900 ? ['여보 지금 몇 시고'] : ['여보 물 좀 갖다도', '올개는 옥수수가 잘됐네', '여보 이거 와 안 파지노']),
    talk: corn,
  },
  {
    id: 'sesame', name: '참깨여사', char: 'sesame_lady', at: [57, 72.8], face: LEFT, weapon: 'watering_can', user: true,
    routine: [{ go: [57, 72.8] }, { face: LEFT }, { swing: 4 }, { wait: 5 }, { go: [57, 71] }, { face: LEFT }, { swing: 3 }, { wait: 6 }, { go: [57.4, 69.6] }, { face: RIGHT }, { wait: 6 }],
    leaves: { at: 1066, say: '여보 같이 가자. 전화는 내가 할란다' },
    mutters: () => ['여보 거는 물 줬다', '고추는 물 많이 주면 안 된다', '아이고 허리야'],
    talk: sesame,
  },
  {
    id: 'u_once', name: '퀘스트깨는중', char: 'user_5', at: [66.2, 60.9], face: LEFT, user: true,
    routine: [{ wait: 20 }, { go: [73, 60.9] }, { face: DOWN }, { wait: 8 }, { go: [66.2, 60.9] }, { face: LEFT }],
    talk: (c) => cycle(c.times, ['한 이랑 갈았는데 동전 세 닢 줌', '이거 버그 아님? 신고해야 되나'], ['또 갈려고요? 왜요?']),
  },
  {
    id: 'u_party1', name: '들개헌터', char: 'user_1', at: [34, 58.4], face: LEFT, weapon: 'sword_iron', user: true,
    talk: () => ['들개 잡을 분 구합니다', '세 마리가 한꺼번에 와요. 둘이 물 때 하나 노리면 됨'],
  },
  {
    id: 'u_party2', name: '방패없음', char: 'user_6', at: [32.6, 59.2], face: RIGHT, user: true,
    mutters: () => ['방패 구합니다', '파티 자리 있음'],
    talk: () => ['저 방패 없어요', '닉네임 보고 귓하지 마세요 진짜로'],
  },
  {
    id: 'u_run', name: '주말만접속', char: 'user_2', at: [30.6, 53], face: DOWN, user: true,
    routine: [{ go: [30.6, 57] }, { go: [31, 70] }, { go: [35.4, 82] }, { go: [36.2, 91] }, { face: DOWN }, { wait: 9 }, { go: [35.4, 82] }, { go: [31, 70] }, { go: [30.6, 57] }, { go: [30.6, 49] }, { wait: 6 }],
    talk: () => ['멧돼지 보고 왔는데', '세 번 연속으로 박아요. 박고 나서 멈출 때 때려야 되는데 그 전에 죽음'],
  },
];
