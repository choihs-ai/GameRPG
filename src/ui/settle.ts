import { GEAR, TINT } from '../content/gear';
import { board, notes } from '../content/phone';
import { fromCode, pack, toCode } from '../core/save';
import { hhmm } from '../sim/clock';
import { dateOf, JOB_OFFERS, weekday, type Picks } from '../sim/life';
import type { World } from '../sim/world';
import { icon } from './icons';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const won = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()}원`, num = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()}`;

/** 홈 화면에 넣으라고 말해 줄 만한 창인지. 아이폰과 아이패드의 사파리 탭일 때만 (18장) */
export function canAddHome() {
  try {
    const n = navigator as Navigator & { standalone?: boolean };
    return window.top === window && n.standalone === false && (/iPhone|iPad/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1));
  } catch { return false; }
}

/** 복사가 막힌 창에서는 고를 수 있는 글로 보여 준다 */
export async function copy(text: string, box: HTMLTextAreaElement) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 옛 방법으로 */ }
  box.hidden = false; box.value = text; box.focus(); box.select();
  try { return document.execCommand('copy'); } catch { return false; }
}

/** 하루의 끝 (1-4). 고른 것을 돌려주면 다음 날이 된다 */
export function settle(w: World, tap: () => void): Promise<Picks> {
  const root = document.getElementById('settle')!, { life } = w, p = w.player, r = life.report!, { m, d } = dateOf(r.day);
  const picks: Picks = { exchange: 0, pay: 0, job: false };
  /** 거래소에 몇 개씩 내놓는지. 누를 때마다 하나씩 늘고, 다 내놓고 또 누르면 도로 거둔다 */
  const goods = [...new Set(w.loot.goods.sort((a, b) => b.price - a.price).map((g) => g.id))], put: Record<string, number> = {}, have = (id: string) => 1 + (p.spare[id] ?? 0), cost = (id: string, n = put[id] ?? 0) => Array.from({ length: n }, (_, k) => w.loot.price(id, k)).reduce((x, y) => x + y, 0);
  const rate = life.rate(r.day), up = rate - life.rate(Math.max(1, r.day - 1)), offer = JOB_OFFERS.includes(r.day);
  const lost = Math.round((r.lost / 1000) * rate), ahead = life.untilRent(r.day);

  // ---- 휴대폰 ----
  const phone = notes(w, r).map((n, i) => `<li data-app="${n.app}" style="animation-delay:${(0.5 + i * 0.35).toFixed(2)}s"><span>${n.app}</span><b>${esc(n.from)}</b><p>${esc(n.text)}</p></li>`).join('');
  const posts = board(w, r.day).map((b) => `<li>${esc(b.title)}${b.replies ? ` <em>${b.replies}</em>` : ''}</li>`).join('');

  // ---- 금전출납부 ----
  let left = r.before;
  const row = (what: string, inn: number, out: number) => { left += inn - out; return `<tr><td>${what}</td><td>${inn ? num(inn) : ''}</td><td>${out ? num(out) : ''}</td><td>${num(left)}</td></tr>`; };
  // 환전금은 아침에 이미 들어와 있어서 정산 전 잔고에 들어 있다. 장부에는 따로 적는다
  left -= r.deposit;
  const rows = [`<tr><td>어제 남은 돈</td><td></td><td></td><td>${num(left)}</td></tr>`, ...(r.deposit ? [row('골드 판 돈', r.deposit, 0)] : []), ...(r.wage ? [row('알바 일당', r.wage, 0)] : []), row('생활비', 0, r.before + r.wage - life.won)].join('');
  const pays = [0, 10_000, 50_000, 100_000].filter((n) => n === 0 || (n < life.won && n < life.owed)), most = Math.min(life.won, life.owed);
  if (most > 0 && life.owed > 0) pays.push(most);
  const button = (key: string, v: number, label: string) => `<button type="button" data-${key}="${v}" aria-pressed="${v === 0}">${label}</button>`;

  root.innerHTML = `
  <div class="phone"><div class="screen scroll">
    <time>${hhmm(w.clock.real)}</time><small>${m}월 ${d}일 ${weekday(r.day)}요일</small>
    <ul class="notes">${phone}</ul>
    <h3>아스테리아 자유게시판</h3><ul class="posts">${posts}</ul>
  </div></div>
  <div class="book scroll">
    <h2>금전출납부</h2>
    <table><thead><tr><th>${m}월 ${d}일</th><th>수입</th><th>지출</th><th>잔액</th></tr></thead><tbody>${rows}</tbody></table>
    ${life.owed > 0 ? `<p class="owed">밀린 월세 <b id="owed"></b>${r.rent ? ' (이번 달 치 48만 원이 더해졌다)' : ''}<span>${ahead ? `25일까지 ${ahead}일` : '오늘이 월세 날'}</span></p>` : '<p class="owed">밀린 월세 없음</p>'}
    <dl><dt>오늘 번 골드</dt><dd>${num(r.gold)}G</dd><dt>가진 골드</dt><dd>${num(p.gold)}G</dd>
      ${r.lost ? `<dt>오늘 잃은 아이템</dt><dd class="lost">약 ${won(Math.max(1, lost))}어치</dd>` : ''}
      <dt>오늘 시세</dt><dd class="rate">1,000G에 ${won(rate)}${up ? ` <i class="${up > 0 ? 'up' : 'down'}">${up > 0 ? '▲' : '▼'}${Math.abs(up)}</i>` : ''}</dd></dl>
    <fieldset${p.gold ? '' : ' hidden'}><legend>골드 팔기</legend><div>${button('exchange', 0, '안 판다')}${button('exchange', 0.5, '절반')}${button('exchange', 1, '전부')}</div><output id="sold"></output></fieldset>
    ${goods.length ? `<fieldset class="goods"><legend>장비 팔기</legend><ul class="scroll">${goods.map((id) => `<li style="--c:${TINT[GEAR[id].grade]}"><button type="button" data-sell="${esc(id)}">${icon(id)}<b>${esc(id)}</b><i></i><span></span></button></li>`).join('')}</ul><output id="goods"></output></fieldset>` : ''}
    <fieldset${most > 0 && life.owed > 0 ? '' : ' hidden'}><legend>월세 보내기</legend><div>${pays.map((n) => button('pay', n, n === 0 ? '안 보낸다' : n === most ? `${n === life.owed ? '전부' : '있는 만큼'}` : `${n / 10_000}만 원`)).join('')}</div></fieldset>
    ${offer ? `<fieldset><legend>내일 알바</legend><div>${button('job', 0, '안 간다')}${button('job', 1, '간다')}</div><output>가면 6만 원. 접속은 저녁 6시부터 세 시간</output></fieldset>` : ''}
    <p class="next">내일 아침 잔액 <b id="after"></b></p>
    <div class="foot"><button type="button" id="code">백업 코드 복사</button><button type="button" id="again">다음 날 접속</button></div>
    <textarea id="codetext" readonly hidden rows="3" aria-label="백업 코드"></textarea>
    <small id="codesaid">다른 기기로 옮기거나 저장이 지워졌을 때 이 코드로 되살린다.</small>
    ${r.day === 3 && canAddHome() ? '<p class="home">사파리는 7일 동안 안 열면 저장을 지운다. 공유 버튼에서 "홈 화면에 추가"를 누르면 안 지워진다. 옮길 때는 백업 코드를 쓴다.</p>' : ''}
  </div>`;
  root.hidden = false;
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>(`#${id}`);

  const show = () => {
    for (const key of ['exchange', 'pay', 'job'] as const) for (const b of root.querySelectorAll<HTMLElement>(`[data-${key}]`)) b.setAttribute('aria-pressed', String(Number(b.dataset[key]) === Number(picks[key])));
    const sold = Math.floor(p.gold * picks.exchange), gear = goods.reduce((sum, id) => sum + cost(id), 0), get = life.worth(sold + gear, r.day);
    for (const b of root.querySelectorAll<HTMLElement>('[data-sell]')) {
      const id = b.dataset.sell!, n = put[id] ?? 0, all = have(id), plus = w.loot.plus(id), worn = Object.values(p.worn).includes(id);
      b.setAttribute('aria-pressed', String(n > 0));
      b.querySelector('i:not(.icon)')!.textContent = `${n ? `${all > 1 ? `${all}개 가운데 ${n}개` : ''}` : all > 1 ? `${all}개` : ''}${n === all && plus ? ` +${plus} 포함` : ''}${worn && (n === all || all === 1) ? ' 끼고 있음' : ''}`.trim();
      b.querySelector('span')!.textContent = won(life.worth(cost(id, Math.max(1, n)), r.day));
    }
    if ($('goods')) $('goods')!.textContent = gear ? `팔면 수수료를 떼고 ${won(life.worth(gear, r.day))}` : '누르면 내놓는다. 많이 풀린 물건은 값이 내린다';
    if ($('sold')) $('sold')!.textContent = sold ? `${num(sold)}G를 팔면 수수료 12%를 떼고 내일 오전에 ${won(life.worth(sold, r.day))}` : '';
    if ($('owed')) $('owed')!.textContent = won(life.owed - picks.pay);
    $('after')!.textContent = won(life.won - picks.pay + get);
  };
  show();

  // 코드는 미리 만들어 둔다. 사파리는 누른 바로 그 순간에만 복사를 허락한다
  let code = '';
  const ready = toCode(pack(w)).then(async (c) => { if (await fromCode(c)) code = c; }).catch(() => {});
  return new Promise((done) => {
    root.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      tap();
      if (b.dataset.exchange) picks.exchange = Number(b.dataset.exchange);
      if (b.dataset.pay) picks.pay = Number(b.dataset.pay);
      if (b.dataset.sell) { const id = b.dataset.sell; put[id] = ((put[id] ?? 0) + 1) % (have(id) + 1); }
      if (b.dataset.job) picks.job = b.dataset.job === '1';
      if (b.id === 'code') {
        const said = $('codesaid')!, go = () => copy(code, $<HTMLTextAreaElement>('codetext')!).then((ok) => { said.textContent = ok ? '복사했다. 메모장 같은 데 붙여 두면 된다.' : '복사가 막혀 있다. 위의 글자를 길게 눌러 복사하면 된다.'; });
        if (code) void go(); else void ready.then(go);
        return;
      }
      if (b.id === 'again') { root.onclick = null; root.hidden = true; root.textContent = ''; picks.sell = goods.flatMap((id) => Array<string>(put[id] ?? 0).fill(id)); done(picks); return; }
      show();
    };
  });
}
