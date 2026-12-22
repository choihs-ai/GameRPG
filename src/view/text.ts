import { ImageSource, Texture } from 'pixi.js';

/** 갈무리 글꼴을 도트 그대로 찍은 그림. 글꼴 크기는 늘 12픽셀이고 키울 때는 정수배로 한다 */
const cache = new Map<string, Texture>();
export function textTexture(text: string, color = '#fff', outline = '#1a1420', bold = false): Texture {
  const key = `${text}|${color}|${outline}|${bold}`;
  const had = cache.get(key);
  if (had) return had;
  const font = `${bold ? 'bold ' : ''}12px Galmuri11`;
  const c = document.createElement('canvas');
  let g = c.getContext('2d', { willReadFrequently: true })!;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width);
  c.width = w + 2; c.height = 16;
  g = c.getContext('2d', { willReadFrequently: true })!;
  g.font = font; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  g.fillText(text, 1, 12);
  // 흐린 가장자리를 잘라 도트만 남기고 둘레에 한 칸 테두리를 두른다
  const src = g.getImageData(0, 0, c.width, c.height), on = (x: number, y: number) => x >= 0 && y >= 0 && x < c.width && y < c.height && src.data[(y * c.width + x) * 4 + 3] > 127;
  g.clearRect(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++) {
      if (on(x, y)) g.fillStyle = color;
      else if (outline && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillStyle = outline;
      else continue;
      g.fillRect(x, y, 1, 1);
    }
  const t = new Texture({ source: new ImageSource({ resource: c, scaleMode: 'nearest' }) });
  cache.set(key, t);
  return t;
}
