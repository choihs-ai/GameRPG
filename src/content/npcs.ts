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
  const hello = known ? ['아까 남문에서 들개 막은 분 맞죠? 덕분에 가게 문 안 닫았어요.', '팔 거 있으면 보여 줘요. 재료는 다 사니까.'] : times === 0 ? ['어서 와요. 필요한 거 있으면 말해요.', '사냥하고 남은 재료도 사요.'] : ['또 왔네요. 뭐 팔 거 있어요?'];
  return {
    lines: hello,
    choices: [
      ...(sum ? [{ label: `재료를 판다 ${sum.toLocaleString()}G`, pick: (): Speech => {
        for (const [k, n] of Object.entries(p.bag)) if (!ITEMS[k].food) w.takeItem(k, n);
        w.gainGold(sum, p.x, p.y, 'coins_many'); w.story.sold = true;
        w.message(`[오늘 시세로 ${w.life.worth(sum, w.clock.day).toLocaleString()}원어치입니다.]`);
        return { lines: ['잠깐만요, 세어 볼게요. 네, 여기 있어요.'] };
      } }] : []),
      ...(p.own.includes('철검') ? [] : [{ label: `철검을 산다 ${price.toLocaleString()}G`, pick: (): Speech => (w.buy('철검') ? { lines: ['잘 골랐어요. 비 맞으면 꼭 닦아 두고요.'] } : { lines: ['골드가 모자라네요. 모아서 다시 와요.'] }) }]),
      { label: '그냥 간다', pick: () => {} },
    ],
  };
}

/** 대장장이. 실패해도 부서지지 않는다는 것부터 알려 준다 */
function smith({ w, times }: TalkContext): Speech {
  const p = w.player, id = p.worn.무기, plus = w.loot.plus(id), scrap = p.scrap || w.loot.meltable.length;
  const lines = times === 0 ? (id === '이 빠진 장검' ? ['그 칼은 이가 다 빠졌네. 그것도 두드리면 쓸 만해져.', '골드랑 쇳조각을 가져와. 실패해도 장비는 안 깨지니까 걱정 말고.'] : ['장비 강화하러 왔어? 골드랑 쇳조각을 가져와.', '실패해도 장비는 안 깨져. 한 번 실패하면 다음엔 더 잘 붙고.'])
    : !scrap ? ['쇳조각이 하나도 없네. 사냥하다 보면 나와.', '안 쓰는 장비를 녹여도 되고.']
    : plus >= 7 ? [`그 ${id}, 내가 만진 거 맞지? 잘 나왔네.`]
    : [w.clock.phase === '밤' ? '늦게까지 고생하네. 뭐 해 줄까?' : '어, 왔어? 뭐 해 줄까?'];
  const open = (what: 'up' | 'melt') => () => { w.emit({ t: 'forge', what }); };
  return { lines, choices: [{ label: '장비 강화하기', pick: open('up') }, { label: '장비 녹이기', pick: open('melt') }, { label: '그냥 간다', pick: () => {} }] };
}

/** 검은 갈기 멧돼지를 잡으면 농가들이 모아 둔 돈을 준다 */
export const BOUNTY = 5000;

/** 농가 주인. 열 이랑씩 밭 갈기를 맡긴다. 더 하겠다면 그날 또 맡긴다 (8-4) */
function farmOwner({ w, times }: TalkContext): Speech | string[] {
  const { farm, life } = w, { job } = w.player;
  if (life.bounty === 'due') {
    life.bounty = 'paid'; w.gainGold(BOUNTY, w.player.x, w.player.y, 'coins_many');
    w.message(`[멧돼지 현상금 ${BOUNTY.toLocaleString()}G를 받았습니다.]`, 'gain');
    return ['멧돼지를 자네가 잡았다고? 아이고, 이 사람아.', '농가 셋이서 모아 둔 돈일세. 얼마 안 되지만 받아 주게.', '남쪽 밭은 내년 봄에나 다시 갈아야겠구먼.'];
  }
  if (w.work.waiting) return { ...w.work.offer(), system: false, lines: ['서른 이랑을 다 갈았구먼! 정말 수고했네.', '약속대로 그 괭이는 자네가 가지게. 저쪽 밭도 같이 쓰고.'] };
  if (farm.mine) return again(farm.strips.some((s) => s.crop) ? times + 1 : times,
    ['저 밭은 자네가 쓰게. 나는 이제 늙어서 다 못 하네.', '씨앗은 하루에 열 자루까지 줄 수 있네. 씨앗값은 받아야겠지만.'],
    ['보리는 하루면 자라고 콩하고 고추는 이틀, 호박은 사흘 걸리네.', '거둔 자리는 다시 갈아야 심을 수 있어.'],
    ['자네가 키운 걸 읍내에서도 찾더구먼. 잘하고 있네.']);
  if (farm.quest) return [`풀이 난 줄을 갈면 되네. ${A_DAY - farm.today}줄 남았어.`];
  const n = farm.total;
  const ask = job !== '무직' && n > 0 ? ['칼 쓰는 사람이 밭일을 하겠다고? 고맙지.', '품삯은 한 이랑에 동전 세 닢일세.']
    : n === 0 ? ['밭 갈 사람을 구하고 있네. 품삯은 한 이랑에 동전 세 닢이야.', '괭이는 여기 있는 걸 쓰면 되네.']
    : n < 10 ? ['또 와 줬구먼. 고맙네.', '하던 데부터 이어서 하면 되네.']
    : n < 20 ? ['벌써 열 이랑이나 갈았구먼.', '서른 이랑을 채우면 이 괭이를 자네한테 주겠네.']
    : ['이제 열 이랑 남았네. 마저 하겠나?'];
  return {
    lines: ask,
    choices: [
      { label: '밭을 간다', pick: (): Speech => {
        farm.take();
        w.message(`[퀘스트 「밭 갈기」를 받았습니다. ${farm.today} / ${A_DAY}]`, 'gain');
        return { lines: [n === 0 ? '저기 풀이 난 줄 끝에 서서 쭉 갈면 되네.' : '풀이 난 줄부터 하면 되네.'] };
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
      '팔로만 하지 말고 괭이를 끝까지 들어야 된다.', '떨어질 때 힘을 딱 주는 기라. 함 해 봐라.',
      ['옥수수아재', '여보 모르는 사람한테 와 그라노'], '보고 있으니까 내가 다 답답해가 안 그라나.',
    ] };
  }
  return again(Math.max(0, times - (remembers('괭이를 가르쳐 줌') ? 1 : 0)),
    ['학생도 농사지으러 왔나? 젊은 사람이 기특하네.', '우리는 밖에서도 농사짓는다. 여는 벌레가 없어가 좋네.'],
    ['우리 아들도 요새 취업 준비하느라 고생한다 아이가.', '밥은 묵고 다니는지 모르겠다. 물어보면 맨날 묵었다 카는데.'],
    ['참깨 심을라 캤는데 여는 참깨 씨가 없다 카네.', '그래가 고추 심었다.'],
    ['학생은 일을 참 야무지게 하네.'],
    ['쉬엄쉬엄해라. 허리 나가면 고생한다.']);
}
function corn({ w, times }: TalkContext): Speech | string[] {
  if (w.clock.t > 900) return ['나는 아홉 시 되면 나가야 된다.', '아들한테 전화 올 시간이라서.'];
  return again(times,
    ['옥수수는 띄엄띄엄 심어야 된다. 붙여 심으면 알이 안 찬다.', '여보 학생이 말 거는데 이거 어데 누르노ㅓ'],
    ['우리 밭은 고라니가 반은 묵는다.', '여는 멧돼지가 있다 카더라. 남쪽 개울 건너는 가지 마라.'],
    ['레벨은 안 올린다. 농사만 지어도 재밌다.'],
    ['학생은 뭐 할라꼬 이래 밭을 가노. 세 닢 받아가 뭐 한다고.']);
}

export const NPCS: NpcDef[] = [
  {
    id: 'bram', name: '브람', char: 'bram', at: [46.4, 34.9], face: DOWN,
    talk: (c) => {
      const { job, rank } = c.w.player;
      if (job === '무초검') return rank >= 10 ? ['이제 나보다 낫다. 더 가르칠 게 없어.', '시간 나면 술이나 한잔하러 와라.'] : rank >= 5 ? ['칼에서 빛이 나가더군. 나도 못 하는 건데.', '어떻게 하는 건지 나중에 좀 알려 다오.'] : rank >= 3 ? ['칼이 전보다 멀리 닿는군. 잘하고 있다.', '발놀림은 더 연습해라.'] : ['허수아비는 그만 치고 사냥을 나가라. 실전만큼 느는 게 없어.', '튕겨내기는 급하게 하지 말고 끝까지 보고 해라.'];
      if (job === '만묘농') return ['농사를 짓는다며? 좋지.', '밭일도 훈련이 된다. 허리 조심하고.'];
      if (c.times === 0) return ['처음 보는 얼굴이군. 칼 써 본 적 있나?', '허수아비는 마음대로 써도 된다.'];
      return cycle(c.dummyHits ? c.times - 1 : 9, ['어깨에 힘이 너무 들어갔다. 힘 빼고 쳐.'], ['세 번째는 크게 휘두르는 만큼 빈틈도 크다.', '치고 나면 바로 굴러서 피해라.'], [`이제 ${NEED - Math.min(NEED - 1, c.dummyHits)}번 남았다.`]);
    },
  },
  {
    id: 'smith', name: '대장장이', char: 'smith', at: [41.8, 34.55], face: RIGHT, weapon: 'hammer',
    routine: [{ face: RIGHT }, { swing: 6 }, { wait: 1.2 }, { go: [41.8, 33.6] }, { go: [44.2, 33.6] }, { face: UP }, { wait: 3 }, { go: [41.8, 33.6] }, { go: [41.8, 34.55] }],
    talk: smith,
  },
  {
    id: 'hagen', name: '하겐', char: 'hagen', at: [25, 21.75], face: DOWN, pose: ['sit', 2],
    talk: (c) => cycle(c.times,
      ['젊은이, 동전 한 닢만 보태 주게.', '예전에는 나도 칼 밥을 먹었는데 다리를 다쳐서 말이야.'],
      ['아까 그 젊은이구먼. 이방인들은 보통 두 번은 말을 안 걸던데.'],
      ['요 며칠 분수 물이 흐리네. 하수도에 쥐가 늘어서 그런가.']),
  },
  {
    id: 'shopkeeper', name: '잡화점 주인', char: 'shopkeeper', at: [9.3, 23.7], face: DOWN,
    talk: shop,
  },
  {
    id: 'innkeeper', name: '여관 주인', char: 'innkeeper', at: [18.4, 23.7], face: DOWN,
    talk: (c) => (c.w.story.stage === 'after' && c.w.player.job === '무초검' && !c.remembers('남문 얘기') ? (c.remember('남문 얘기'), ['남문에서 들개 떼를 막았다며? 손님들이 온통 그 얘기야.', '맥주 한 잔은 내가 살 테니 나중에 들르게.']) : cycle(c.times,
      ['「졸린 거위」에 어서 오게. 방은 다 찼는데 맥주는 있네.', '이방인이 갑자기 늘어서 요새 정신이 없어.'],
      ['훈련장에서 허수아비 치고 온 손님들은 다들 팔이 아프다더군.'],
      ['보리목 농가에서 밭 갈 사람을 구한다던데 자네도 해 보겠나?', '품삯이 적어서 다들 하루 하고 그만두는 모양이야.'],
      ['검은 갈기 멧돼지 얘기는 들었나? 농가들이 그놈 때문에 남쪽 밭을 버렸다네.', '올해 보릿값이 걱정이야.'])),
  },
  {
    id: 'marcel', name: '마르셀', char: 'marcel', at: [21, 34.9], face: DOWN,
    talk: (c) => cycle(c.times,
      ['어서 오게. 찾는 책이라도 있나?', '이방인이 볼 만한 건 경비대 교범 정도겠군. 처음부터 끝까지 기본 베기 얘기뿐이지만.'],
      ['광장 동쪽 신전 터에 석상이 있네. 이름이 깎여 나갔지.', '나도 오래 찾아봤는데 누구 석상인지 기록이 없어.'],
      ['『로엔 농사력』도 한번 보게. 보리목 농부가 쓴 책이라 밭 가는 얘기가 아주 자세해.', '서른 이랑은 갈아 봐야 밭을 안다고 적혀 있더군.']),
  },
  {
    id: 'tobi', name: '토비', char: 'tobi', at: [10.8, 38.7], face: DOWN,
    talk: (c) => cycle(c.times,
      ['버릴 거 있으면 저기 두고 가. 고철은 무게로 쳐 줄게.', '이방인들은 멀쩡한 칼도 막 버리고 가더라.'],
      ['저기 있는 건 마음대로 봐도 돼. 가져갈 거면 말하고.']),
  },
  {
    id: 'clerk', name: '길드 접수원', char: 'clerk', at: [47.2, 23.7], face: DOWN,
    talk: (c) => (c.w.player.job !== '무직' ? ['이미 직업이 있으시네요. 그럼 따로 등록하실 건 없어요.'] : c.level >= 10 ? ['전직 접수는 다음 주부터 받습니다. 조금만 기다려 주세요.'] : [`지금 레벨 ${c.level}이시네요. 10이 되면 다시 와 주세요.`, '직업이 없으면 레벨 20에서 더 안 오르니까 잊지 마시고요.']),
  },
  {
    id: 'guard_w', name: '경비병', char: 'guard', at: [28.6, 41], face: DOWN, weapon: 'spear',
    talk: (c) => (c.phase === '밤' ? ['밤에는 밀밭에 들어가지 마시오.', '허수아비가 움직인다는 신고가 계속 들어오고 있소.'] : c.level < 3 ? ['남문 밖은 보리목 들녘이오.', '개울 건너에는 들개가 떼로 다니니 조심하시오.'] : ['사냥 가시오? 뿔토끼를 얕보지 마시오.', '오늘만 세 명이 실려 왔소.']),
  },
  {
    id: 'guard_e', name: '경비병', char: 'guard', at: [32.4, 41], face: DOWN, weapon: 'spear',
    talk: () => ['북쪽 하수도에 쥐가 늘었소.', '처음이면 거기서 몸을 푸는 게 좋을 거요.'],
  },
  { id: 'guard_n', name: '경비병', char: 'guard', at: [29, 15.2], face: DOWN, weapon: 'spear', talk: () => ['남작님은 이방인을 만나지 않으시오.', '돌아가시오.'] },
  { id: 'guard_m', name: '경비병', char: 'guard', at: [32, 15.2], face: DOWN, weapon: 'spear', talk: () => ['저택 앞에서는 칼을 뽑지 마시오.'] },

  {
    id: 'u_dummy', name: '칼만판다', char: 'user_3', at: [50.9, 37.7], face: LEFT, weapon: 'sword_wood', user: true,
    routine: [
      { go: [50.8, 37.75] }, { face: LEFT }, { swing: 10 }, { wait: 2.5 }, { face: DOWN }, { wait: 1.5 },
      { go: [52.4, 39.6] }, { go: [39.4, 39.6] }, { go: [39.2, 36.4] }, { go: [30.5, 36.4] }, { go: [30.5, 29] }, { wait: 14 },
      { go: [30.5, 36.4] }, { go: [39.2, 36.4] }, { go: [39.4, 39.6] }, { go: [52.4, 39.6] },
    ],
    talk: () => ['앗 잠깐만요 지금 세는 중이라', '몇 번까지 했더라'],
  },
  {
    id: 'u_walk1', name: '하늘이88', char: 'user_1', at: [12, 24.6], face: RIGHT, user: true,
    routine: [{ go: [28, 24.7] }, { go: [28.8, 23.3] }, { go: [32.2, 23.3] }, { go: [33, 24.7] }, { go: [50, 24.7] }, { wait: 5 }, { go: [34.5, 24.7] }, { go: [33.6, 27.6] }, { go: [27.4, 27.6] }, { go: [26.6, 24.7] }, { go: [11, 24.7] }, { wait: 6 }],
    talk: (c) => cycle(c.times, ['골드 여기서 파는 건 줄 알았는데', '로그아웃하고 폰으로 하는 거래요'], ['쥐 꼬리는 그냥 버리세요. 3골드밖에 안 해요']),
  },
  {
    id: 'u_walk2', name: '새벽반장', char: 'user_4', at: [30.2, 34], face: DOWN, weapon: 'sword_iron', user: true,
    routine: [{ go: [30.2, 40] }, { wait: 4 }, { go: [30.2, 29.5] }, { go: [28.6, 27.4] }, { go: [28.6, 19.5] }, { go: [30.5, 17.5] }, { wait: 5 }, { go: [34.4, 19.5] }, { go: [34.4, 27.4] }, { go: [30.2, 29.5] }],
    talk: (c) => cycle(c.times, ['남문 나가면 바로 사냥터예요', '처음엔 토끼 잡으세요. 들개는 몰려다녀서 힘들어요'], ['밭 갈기 퀘는 하지 마세요. 보상이 3골드예요']),
  },
  {
    id: 'u_fountain', name: '감자수프', char: 'user_2', at: [32.4, 26.7], face: LEFT, user: true, pose: ['sit', 1],
    talk: () => ['안녕하세요', '전 그냥 앉아 있어요. 여기 바람이 시원해서'],
  },
  {
    id: 'u_board', name: '무과금전사', char: 'user_6', at: [27.9, 21.4], face: UP, user: true,
    talk: () => ['파티 글이 하나도 없네', '쥐 잡으러 가실래요?'],
  },

  // ---- 보리목 들녘 ----
  {
    id: 'farmer', name: '농가 주인', char: 'farmer', at: [63.4, 60.7], face: DOWN,
    routine: [{ go: [63.4, 60.7] }, { face: DOWN }, { wait: 26 }, { go: [70, 60.7] }, { face: DOWN }, { wait: 12 }],
    hours: { 밤: [{ go: [68.4, 59] }, { face: DOWN }, { wait: 900 }] },
    mutters: (w) => (w.farm.mine ? ['잘 갈았구먼.', '올해는 농사가 되겠어.'] : w.farm.today ? ['쉬면서 하게.', '줄을 잘 맞췄구먼.'] : ['혼자 하려니 끝이 없구먼.', '풀이 또 자랐네.']),
    talk: farmOwner,
  },
  {
    id: 'corn', name: '옥수수아재', char: 'corn_uncle', at: [55.2, 68.2], face: LEFT, weapon: 'hoe', user: true,
    routine: [{ go: [55.2, 68.2] }, { face: LEFT }, { swing: 6 }, { wait: 5 }, { go: [55.2, 69.6] }, { face: LEFT }, { swing: 5 }, { wait: 4 }, { go: [56.6, 70.4] }, { face: RIGHT }, { wait: 7 }],
    leaves: { at: 1056, say: '아들 전화 올 시간이라 먼저 나간데이' },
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
    id: 'u_once', name: '도토리묵', char: 'user_5', at: [66.2, 60.9], face: LEFT, user: true,
    routine: [{ wait: 20 }, { go: [73, 60.9] }, { face: DOWN }, { wait: 8 }, { go: [66.2, 60.9] }, { face: LEFT }],
    talk: (c) => cycle(c.times, ['밭 한 줄 갈았는데 3골드 주네요', '원래 이래요?'], ['또 하시게요? 대단하시다']),
  },
  {
    id: 'u_party1', name: '블랙윈드', char: 'user_1', at: [34, 58.4], face: LEFT, weapon: 'sword_iron', user: true,
    talk: () => ['들개 파티 구해요', '한 마리 치면 근처에 있는 애들 다 오니까 조심하세요'],
  },
  {
    id: 'u_party2', name: '곰탱이', char: 'user_6', at: [32.6, 59.2], face: RIGHT, user: true,
    mutters: () => ['방패 삽니다', '들개 파티 2/4'],
    talk: () => ['혹시 방패 파세요?', '탱커 하고 싶은데 파는 데가 없네요'],
  },
  {
    id: 'u_run', name: '주말만접속', char: 'user_2', at: [30.6, 53], face: DOWN, user: true,
    routine: [{ go: [30.6, 57] }, { go: [31, 70] }, { go: [35.4, 82] }, { go: [36.2, 91] }, { face: DOWN }, { wait: 9 }, { go: [35.4, 82] }, { go: [31, 70] }, { go: [30.6, 57] }, { go: [30.6, 49] }, { wait: 6 }],
    talk: () => ['멧돼지 보러 갔다가 죽었어요', '세 번 돌진하고 나면 잠깐 멈추는데 그때 때리면 될 것 같아요'],
  },

  // ---- 카이제르 길드. 이야기가 부를 때만 나온다 (sim/rival.ts) ----
  { id: 'kuro', name: '쿠로', char: 'kuro', at: [36.4, 23.6], face: LEFT, weapon: 'sword_iron', user: true, talk: () => ['안녕하세요'] },
  { id: 'guild_a', name: '민트초코', char: 'guild_a', at: [36.4, 26.2], face: LEFT, weapon: 'cane', user: true, talk: () => ['안녕하세요'] },
  { id: 'guild_b', name: '돌격대장', char: 'guild_b', at: [33.2, 30.4], face: UP, weapon: 'sword_iron', user: true, talk: () => ['안녕하세요'] },
  { id: 'kaizer', name: '카이제르', char: 'kaizer', at: [35.4, 22.8], face: DOWN, weapon: 'halberd', user: true, talk: () => ['안녕하세요'] },
];
