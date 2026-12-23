import { Rng } from '../core/math';
import { dateOf, JOB_OFFERS, RENT_DAY, type Report } from '../sim/life';
import type { World } from '../sim/world';
import { TITLE_BOAR } from './titles';

/** 휴대폰에 쌓인 것 하나 */
export interface Note { app: '문자' | '메신저' | '전화' | '은행' | '메일' | '쪽지'; from: string; text: string }

const sms = (from: string, text: string): Note => ({ app: '문자', from, text });
const talk = (text: string): Note => ({ app: '메신저', from: '국밥에소주', text });
const call = (from: string, text: string): Note => ({ app: '전화', from, text });
const mail = (from: string, text: string): Note => ({ app: '메일', from, text });

/** 날마다 정해진 연락. 없는 날은 아래 주머니에서 꺼낸다 */
const DAYS: Record<number, Note[]> = {
  1: [talk('접속해 봤어? 오늘 남문에 들개 들어왔다던데\n나는 퇴근하고 8시쯤 들어가. 모르는 거 있으면 물어봐'), sms('집주인 할머니', '301호 학생 택배 잘 받았지요. 월세는 언제쯤 되겠어요')],
  2: [talk('10렙 되면 바로 전직해\n무직은 20렙이 끝이라 오래 해 봐야 손해야')],
  3: [mail('한빛물산 채용팀', '지원해 주셔서 감사합니다. 아쉽게도 이번 전형에서는 모시지 못하게 되었습니다')],
  4: [talk('보리목 가 봤어? 밭 갈기 퀘는 하지 마\n계산해 보니까 시급이 몇백 원이야')],
  5: [sms('도서관', '대출하신 도서 1권이 연체되었습니다. 「한 달 완성 엑셀」 반납 바랍니다')],
  6: [talk('들개는 한 마리 치면 옆에 있는 애들까지 다 와\n벽 등지고 싸우면 좀 나아')],
  7: [mail('채용 알림', '관심 기업 「대성유통」 서류 접수가 이틀 뒤 마감됩니다')],
  8: [call('집주인 할머니', '"밥은 먹고 다녀요? 다른 게 아니라 월세 때문에 전화했어. 두 달 치라 나도 좀 그렇네."')],
  9: [mail('대성유통', '서류 전형 결과를 안내드립니다. 아쉽게도 합격자 명단에 포함되지 않으셨습니다')],
  11: [sms('통신사', '3월 요금 38,500원이 부모님 계좌에서 납부되었습니다')],
  12: [talk('멧돼지 잡아 봤어?\n돌진 세 번 하고 나면 멈추거든. 그때 때려')],
  13: [mail('우진소프트 인사팀', '서류 전형에 합격하셨습니다. 면접 일정은 따로 연락드리겠습니다')],
  14: [talk('너 지금 몇 렙이야?\n설마 아직도 무직은 아니지')],
  15: [call('엄마', '"김치 부쳤다. 받으면 바로 냉장고에 넣어라. 베란다에 놔두지 말고."')],
};
const MOM = [
  '"밥은 묵었나. 라면 묵지 말고 밥을 해 묵어라."', '"요새 저녁마다 니 아빠랑 뭐 좀 한다고 바쁘다. 나중에 얘기해 줄게."', '"공부도 쉬엄쉬엄해라. 눈 나빠진다."', '"아빠 바꿔 줄까? 아, 됐단다. 잘 있으면 됐단다."',
  '"여는 비 온다. 거는 어떻노. 창문 닫고 자라."', '"돈 필요하면 말해라. 없다 카지 말고."', '"아빠가 옥수수를 또 심었다. 다 묵지도 못하는데."',
];
const FRIEND = [
  '오늘 회식이라 못 들어가\n내일 보자', '너 요새 나보다 오래 하는 거 같은데', '포션 아끼지 말고 먹어\n죽으면 가방에 든 거 없어져서 더 손해야', '주말에 국밥 먹을래? 내가 살게', '구르기는 빨간 바닥이 거의 다 찼을 때 눌러', '거래소 수수료 12%는 너무하지 않냐',
];
const JUNK = [mail('채용 알림', '회원님이 관심 가질 만한 공고 3건이 올라왔습니다'), sms('배달', '주문하신 음식을 문 앞에 두었습니다'), sms('동네 마트', '[광고] 두부 990원. 내일까지'), mail('우진소프트 인사팀', '내부 사정으로 면접 일정이 연기되었습니다. 다시 안내드리겠습니다'), sms('헬스장', '회원권이 만료되었습니다. 이번 달 재등록 시 만 원 할인')];
const JOBS = ['내일 오전 9시~오후 5시 물류센터 분류. 일당 6만 원입니다. 가능하시면 답장 주세요', '내일 오전 8시~오후 4시 행사장 의자 나르기. 일당 6만 원. 점심 제공', '내일 오전 9시~오후 5시 전단지 배포. 일당 6만 원. 비 와도 합니다', '내일 오전 9시~오후 5시 물류센터 상차. 일당 6만 원. 장갑 드려요', '내일 오전 7시~오후 3시 이사 보조. 일당 6만 원. 엘리베이터 있어요'];

/** 그날 밤 휴대폰에 떠 있는 것들. 중요한 것이 위로 온다 */
export function notes(w: World, r: Report): Note[] {
  const { life, farm } = w, { day } = r, rng = new Rng(life.seed * 131 + day), out: Note[] = [];
  if (r.deposit) out.push({ app: '은행', from: '입금', text: `아스테리아 거래소 ${r.deposit.toLocaleString()}원` });
  if (r.wage) out.push({ app: '은행', from: '입금', text: `일당 ${r.wage.toLocaleString()}원` });

  // 집주인: 문자, 전화, 문 앞 쪽지, 마지막 말 (1-3)
  const date = dateOf(day).d;
  if (life.lastPay && life.owed <= 0) out.push(sms('집주인 할머니', '다 받았어요. 고생했네. 문 앞에 반찬 뒀으니까 그릇은 천천히 줘요'));
  else if (life.lastPay) out.push(sms('집주인 할머니', `${life.lastPay.toLocaleString()}원 들어온 거 봤어요. 고마워요 학생`));
  else if (date === RENT_DAY && life.owed > 0) out.push(sms('집주인 할머니', '학생 오늘 월세 날이에요'));
  else if (life.owed > 0 && day === 16) out.push({ app: '쪽지', from: '현관문에 붙어 있던 쪽지', text: '301호. 전화를 안 받아서 적어 둬요. 시간 될 때 얘기 좀 해요. 2층 집주인' });
  else if (life.owed > 0 && day >= 26 && (day - 26) % 7 === 0) out.push(call('집주인 할머니', '"나도 사정이 있어서 그래. 다음 달까지 안 되면 방을 빼 줘야 돼요."'));

  const { beat } = w.rival;
  if (beat.kaizer === day) out.push(talk('야 너 진짜 카이제르 이겼어?\n나 회사에서 그 영상 세 번 봤다'));
  else if (beat.kuro === day) out.push(talk('게시판에 결투 영상 올라왔는데 그거 너지?\n닉네임 가렸는데 옷 보고 알았다'));

  if (r.dug && farm.total === r.dug) out.push(call('엄마', '"밥은 묵었나. 오늘 어떤 학생이 일하는 거 보는데 니 생각이 나더라. 몸 조심하고."'));
  else if (day % 3 === 0 && !DAYS[day]?.some((n) => n.from === '엄마')) out.push(call('엄마', MOM[(day / 3 - 1) % MOM.length]));
  if (day === 10) out.push(talk(life.rate(10) >= life.rate(9) ? '오늘 시세 올랐더라. 골드 팔 거면 지금 팔아\n나는 저번에 제일 쌀 때 팔아서 아직도 배 아파' : '시세 떨어졌더라. 급한 거 아니면 며칠 기다렸다 팔아\n나는 저번에 제일 쌀 때 팔아서 아직도 배 아파'));
  else out.push(...(DAYS[day] ?? [rng.next() < 0.6 ? talk(FRIEND[(day * 5) % FRIEND.length]) : rng.pick(JUNK)]));
  if (life.jobDay && (day === life.jobDay + 1 || day === life.jobDay + 4)) out.push(sms('프리즘랩', '안녕하세요 고객님. 프리즘랩 플레이어경험팀입니다. 잠시 통화 가능하실까요?'));

  const job = JOB_OFFERS.indexOf(day);
  if (job >= 0) out.push(sms('단기알바 김실장', JOBS[job]));
  return out;
}

/** 커뮤니티 게시판. 질문과 공략과 자랑과 푸념이 섞인다 */
const BOARD: Record<number, string[]> = {
  1: ['들개한테 계속 죽는데 저만 그런가요', '[공략] 1~5레벨 사냥터 정리', '남문에 들개 들어온 거 이벤트예요?', 'VR 멀미 심한 분 계신가요', '거래소 입금 언제 들어와요?', 'NPC랑 얘기하다가 한 시간 지나감'],
  2: ['[질문] 힘이랑 민첩 중에 뭐 찍어요', '보리목 토끼 하루에 골드 얼마나 나오세요', '골드 시세표 만들었습니다 (매일 갱신)', '서리검 먹었다 ㅋㅋㅋㅋ', '[공략] 들개는 벽 등지고 잡으세요', '여관 방은 못 빌려요?'],
  3: ['카이제르 벌써 14렙이네', '[질문] 화염검이랑 번개검 중에 뭐가 좋아요?', '밭 갈기 퀘 보상 3골드 오타 아님?', '거래소 첫 입금 인증합니다', '길드 추천 좀요'],
  4: ['강화 실패하면 부서져요?', '[공략] 하수도 쥐왕 패턴 정리', '들개 가죽은 어디에 팔아요', '시세 오늘 왜 이래요', '파티 찾기 기능 좀 만들어 주세요'],
  5: ['전직 뭐 할지 아직도 못 정함', '밤에 밀밭 갔다가 심장 떨어질 뻔', '무명검 먹은 사람 진짜 있음?', '보리목 옥수수밭 아저씨 NPC인 줄 알았는데 유저였음', '[질문] 무직으로 20렙까지 키워도 되나요'],
  6: ['검은 갈기 멧돼지 같이 잡으실 분', '토끼 뿔 값 떨어졌네', '주말이라 사람 진짜 많다', '[공략] 멧돼지는 세 번째 돌진 뒤에 멈춥니다', '남작 저택은 언제 열려요?'],
  7: ['일주일 해 본 후기', '[공략] 직업별 장단점 정리', '이번 주에 골드로 얼마 버셨어요', '프리즘랩 문의했는데 답변 빠르네요', '철검 4천 주고 샀는데 다음 날 용병의 검 나옴'],
};
const POOL = [
  '보리목 풍차 안에는 못 들어가요?', '골드 팔아서 월세 냈다', 'NPC한테 반말했더니 대답 짧아짐', '카이제르 길드 가입 조건 아시는 분', '멧돼지 혼자 잡는 영상 (6분 12초)', '게임 끄고 나니까 밤이더라', '헌책방 책 다 읽어 본 사람', '밭쥐는 이삭 흔들리는 데 보면 있어요',
  '[공략] 가방은 사냥 끝나면 바로 비우세요', '취준생인데 이거 하고 있어도 되나', '첫 직업 뭐 할 거예요? (투표)', '하수도 냄새까지 구현할 필요가 있었냐', '남문 경비병 밤에도 서 있네', '[질문] 장신구는 어디서 나와요', '토끼 발 끼면 진짜 장비 잘 나와요?', '강화 +7에서 다섯 번 실패함',
  '친구 추가 하실 분', '[거래] 쌍날검 삽니다', '금뿔토끼 어떻게 잡아요 너무 빠름', '밤 사냥 좋아하는 사람 있어요?', '오늘 접속 시간 다 씀', '[질문] 레벨 몇에 들개 잡으세요',
];
/** 첫날 남문에서 들개를 막은 것을 본 사람들. 뭐라고 대답했는지에 따라 다르다 */
const TOLD: Record<string, string> = { 기본: '남문에서 들개 튕겨내던 분 기본 공격이라던데 진짜예요?', 브람: '훈련장 300번 퀘 끝까지 하면 검 가르쳐 준대요', 무시: '남문에서 들개 막은 분 닉네임 아시는 분' };

/** 그날 게시판 제목들 */
export function board(w: World, day: number): { title: string; replies: number }[] {
  const { jobDay, seed } = w.life, rng = new Rng(seed * 977 + day), titles = [...(BOARD[day] ?? [])];
  if (w.player.job === '무초검' && day === jobDay) titles.splice(2, 0, TOLD[w.story.told] ?? TOLD.무시);
  if (w.player.job === '무초검' && day === jobDay + 1) titles.splice(3, 0, '훈련장 300번 퀘 했는데 스킬이 없대서 거절함');
  const { beat, raids } = w.rival;
  if (beat.kaizer === day) titles.splice(1, 0, '카이제르 결투 진 영상 있음 (47초)');
  else if (beat.kuro === day) titles.splice(1, 0, '남쪽 사냥터 길드 자리 결투로 풀렸대요');
  if (raids && day === w.clock.day && !w.player.titles.includes(TITLE_BOAR)) titles.splice(3, 0, raids > 1 ? '카이제르 길드 멧돼지 또 전멸 ㅋㅋㅋ' : '[질문] 멧돼지 길드로 가도 못 잡아요?');
  for (let i = 0; titles.length < 8 && i < 40; i++) { const t = rng.pick(POOL); if (!titles.includes(t)) titles.push(t); }
  return titles.slice(0, 8).map((title) => ({ title, replies: Math.floor(rng.range(0, 1) ** 2 * 70) }));
}
