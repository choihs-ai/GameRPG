import { loadSheet } from '../core/assets';
import type { LpcFile } from '../view/types';

const SIZE = 28, CELL = 64;
const kept = new Map<string, Promise<HTMLCanvasElement>>();

/** 대화창에 넣을 얼굴. 정면으로 선 그림에서 머리와 어깨만 잘라 낸다 */
export function face(lpc: LpcFile, char: string) {
  let f = kept.get(char);
  if (!f) kept.set(char, (f = loadSheet(`chars/${char}.png`).then(({ image }) => {
    const { anims } = lpc.characters[char], y = ((anims.idle ?? anims.walk).row + 2) * CELL, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
    c.width = c.height = CELL; g.drawImage(image, 0, y, CELL, CELL, 0, 0, CELL, CELL);
    // 머리 모양과 모자마다 꼭대기가 다르다
    const { data } = g.getImageData(0, 0, CELL, CELL), top = Math.max(0, Math.floor(data.findIndex((v, i) => i % 4 === 3 && v > 0) / 4 / CELL) - 1);
    c.width = c.height = SIZE; g.drawImage(image, (CELL - SIZE) / 2, y + top, SIZE, SIZE, 0, 0, SIZE, SIZE);
    return c;
  })));
  return f;
}
