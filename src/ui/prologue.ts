import type { Note } from '../content/phone';

/** 접속하기 전. 왜 이 게임을 하는지를 휴대폰으로 보여 준다. 누르면 넘어간다 */
interface Page { when?: string; notes?: (Omit<Note, 'app'> & { app: Note['app'] | '장터' })[]; text: string[]; choices?: [label: string, next: number][]; next?: number }
const PAGES: Page[] = [
  { when: '금요일', notes: [{ app: '메일', from: '대명제과 채용팀', text: '귀하의 뛰어난 역량에도 불구하고 한정된 인원으로 인해' }], text: ['서른일곱 번째다.', '끝까지 안 읽어도 뒤가 뭔지 안다.'] },
  { when: '어제', notes: [{ app: '은행', from: '잔액', text: '74,000원' }, { app: '문자', from: '집주인 할머니', text: '삼공일호 학생 큰 택배 왔길래 올려 놨어요. 두 달 치 96만 원은 언제쯤 될까' }], text: ['월세가 두 달 밀렸다. 96만 원.', '통장에는 7만 4천 원이 있다. 하루에 만 천 원씩 쓰면 엿새를 버틴다.'] },
  { when: '어제', notes: [{ app: '메일', from: '프리즘랩', text: '「아스테리아」 오픈 기념 이벤트에 당첨되셨습니다. 접속기는 택배로 보내 드렸습니다' }], text: ['큰 택배가 이거였다. 응모한 줄도 까먹고 있었다.', '머리에 쓰고 누우면 다른 세상에 들어간다는 기계다. 게임은 해 본 적이 거의 없다.'], choices: [['중고로 판다', 3], ['일단 써 본다', 4]] },
  { when: '오늘', notes: [{ app: '장터', from: '아스테리아 접속기', text: '매물 1,204건. 최저가 30,000원\n이벤트로 받은 새 제품 다수' }], text: ['다들 같은 생각을 했다.', '3만 원으로는 사흘을 못 버틴다.'], next: 4 },
  { when: '오늘', notes: [{ app: '메신저', from: '국밥에소주', text: '야 그거 팔지 마\n거기서 번 골드 진짜 돈으로 바꿔 줌\n요새 1,000골드에 2,800원쯤' }], text: ['계산해 봤다. 96만 원이면 수수료 떼고 39만 골드.', '벌 수 있는 돈인지는 모르겠다.', '서류 서른여덟 번째보다는 빨라 보였다.'] },
];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function prologue(tap: () => void): Promise<void> {
  const root = document.getElementById('settle')!;
  root.className = 'pro';
  root.innerHTML = `<div class="phone"><div class="screen scroll"><time>14:48</time><small>3월 1일 월요일</small><ul class="notes"></ul></div></div>
    <div class="told"><div class="words" aria-live="polite"></div><div class="pick"></div><small class="go">누르면 넘어간다</small></div><button type="button" id="skip">건너뛰기</button>`;
  root.hidden = false;
  const list = root.querySelector('.notes')!, words = root.querySelector('.words')!, pick = root.querySelector('.pick')!, go = root.querySelector<HTMLElement>('.go')!;
  let at = 0, said = 0, since = 0;
  const line = () => { const p = document.createElement('p'); p.textContent = PAGES[at].text[said++]; words.append(p); since = performance.now(); ready(); };
  const ready = () => {
    const page = PAGES[at], all = said >= page.text.length;
    pick.innerHTML = all && page.choices ? page.choices.map(([label, n]) => `<button type="button" data-to="${n}">${esc(label)}</button>`).join('') : '';
    go.style.visibility = all && page.choices ? 'hidden' : '';
  };
  const open = (n: number) => {
    at = n; said = 0; words.textContent = '';
    list.insertAdjacentHTML('afterbegin', (PAGES[n].notes ?? []).map((o, i) => `<li data-app="${o.app}" style="animation-delay:${i * 0.25}s"><span>${o.app}</span><b>${esc(o.from)}</b><i>${PAGES[n].when ?? ''}</i><p>${esc(o.text)}</p></li>`).join(''));
    root.querySelector('.screen')!.scrollTop = 0;
    line();
  };
  open(0);
  return new Promise((done) => {
    const end = () => { root.onclick = null; removeEventListener('keydown', key); root.hidden = true; root.textContent = ''; root.className = ''; done(); };
    const next = () => {
      const page = PAGES[at];
      // 넘기던 손가락이 두 번 눌러 글을 건너뛰지 않게 한다
      if (performance.now() - since < 250) return;
      tap();
      if (said < page.text.length) { line(); return; }
      if (page.choices) return;
      const to = page.next ?? at + 1;
      if (to < PAGES.length) open(to); else end();
    };
    const key = (e: KeyboardEvent) => { if (!e.repeat && ['Space', 'Enter', 'KeyE', 'KeyJ'].includes(e.code)) { e.preventDefault(); next(); } };
    addEventListener('keydown', key);
    root.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) { next(); return; }
      tap();
      if (b.id === 'skip') end(); else open(Number(b.dataset.to));
    };
  });
}
