import { loadImage } from '../core/assets';
import { fromCode, type Save } from '../core/save';
import { prologue } from './prologue';
import { canAddHome } from './settle';
import type { LpcFile } from '../view/types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const LOOKS = ['hero_a', 'hero_b', 'hero_c', 'hero_d'];

/** 타이틀과 캐릭터 만들기 (15장). 고르면 약속이 풀린다 */
export function titleScreen(lpc: LpcFile, saved: Save | undefined, tap: () => void): Promise<{ save?: Save; name: string; look: string }> {
  return new Promise((done) => {
    let look = LOOKS[Math.floor(Math.random() * LOOKS.length)], live = true;
    const leave = (r: { save?: Save; name: string; look: string }) => { live = false; tap(); $('title').classList.add('gone'); setTimeout(() => $('title').remove(), 450); done(r); };

    if (canAddHome()) { $('home').hidden = false; $('home').textContent = '공유 버튼에서 "홈 화면에 추가"를 누르고 거기서 시작하면 저장이 안 지워집니다.'; }
    if (saved) {
      $('resume').hidden = false;
      $('resume').innerHTML = `이어하기<small>${saved.day}일째, Lv.${saved.level}</small>`;
      $('resume').addEventListener('click', () => leave({ save: saved, name: saved.name, look: saved.look }));
    }
    $('fresh').addEventListener('click', () => { tap(); $('menu').hidden = true; void prologue(tap).then(() => { $('make').hidden = false; }); });
    $('restore').addEventListener('click', () => { tap(); $('menu').hidden = true; $('paste').hidden = false; });
    $('unpaste').addEventListener('click', () => { tap(); $('menu').hidden = false; $('paste').hidden = true; });
    $('load-code').addEventListener('click', () => {
      const box = $<HTMLTextAreaElement>('codein');
      void fromCode(box.value).then((save) => {
        if (!save) { $('codebad').textContent = '코드가 맞지 않습니다. 처음부터 끝까지 복사됐는지 확인해 주세요.'; return; }
        box.blur(); leave({ save, name: save.name, look: save.look });
      });
    });
    $('back').addEventListener('click', () => { tap(); $('menu').hidden = false; $('make').hidden = true; });

    const run = lpc.characters.hero_a.anims.walk, cards: { g: CanvasRenderingContext2D; img: HTMLImageElement; look: string }[] = [];
    for (const id of LOOKS) {
      const b = document.createElement('button'), c = document.createElement('canvas');
      b.type = 'button'; b.setAttribute('aria-label', lpc.characters[id].name); b.setAttribute('aria-pressed', String(id === look));
      c.width = 48; c.height = 56;
      b.append(c); $('looks').append(b);
      b.addEventListener('click', () => { look = id; tap(); for (const o of $('looks').children) o.setAttribute('aria-pressed', String(o === b)); });
      void loadImage(`chars/${id}.png`).then((img) => cards.push({ g: c.getContext('2d')!, img, look: id }));
    }
    const draw = (t: number) => {
      if (!live) return;
      for (const c of cards) {
        const f = c.look === look ? 1 + (Math.floor(t / 90) % 8) : 0;
        c.g.clearRect(0, 0, 48, 56);
        c.g.drawImage(c.img, f * 64 + 8, (run.row + 2) * 64 + 8, 48, 56, 0, 0, 48, 56);
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);

    // 폼을 쓰지 않는다. 아티팩트처럼 가둔 틀에서는 폼 제출이 막혀 아무 일도 안 일어난다
    const input = $<HTMLInputElement>('name');
    const enter = () => { input.blur(); leave({ name: input.value.trim() || '이방인', look }); };
    $('go').addEventListener('click', enter);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) enter(); });
    $('load').hidden = true;
  });
}
