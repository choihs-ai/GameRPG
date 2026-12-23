import { ImageSource, Rectangle, Texture } from 'pixi.js';

/** 한 파일 빌드에서는 에셋이 base64 로 여기 들어 있다 */
const packed = (globalThis as { __ASSETS__?: Record<string, string> }).__ASSETS__;
const MIME: Record<string, string> = { png: 'image/png', mp3: 'audio/mpeg', json: 'application/json' };

const bytesOf = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export function assetUrl(path: string) {
  if (!packed) return `./assets/${path}`;
  return `data:${MIME[path.split('.').pop()!]};base64,${packed[path]}`;
}
export async function loadBytes(path: string): Promise<ArrayBuffer> {
  if (packed) return bytesOf(packed[path]).buffer;
  const r = await fetch(assetUrl(path));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.arrayBuffer();
}
export const loadJson = async <T>(path: string) => JSON.parse(new TextDecoder().decode(await loadBytes(path))) as T;

export async function loadImage(path: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = assetUrl(path);
  await img.decode();
  return img;
}

const toSource = (resource: HTMLImageElement | HTMLCanvasElement) => new ImageSource({ resource, scaleMode: 'nearest', autoGenerateMipmaps: false });

/** 시트 한 장과 거기서 잘라 낸 그림들 */
export class Sheet {
  private source: ImageSource;
  private cut = new Map<string, Texture>();
  private whiteSource?: ImageSource;
  /** twin 은 모양이 똑같은 시트. 하얀 그림은 그쪽 것을 같이 쓴다 */
  constructor(readonly image: HTMLImageElement | HTMLCanvasElement, private twin?: Sheet) { this.source = toSource(image); }

  get(x: number, y: number, w: number, h: number, white = false): Texture {
    if (white && this.twin) return this.twin.get(x, y, w, h, true);
    const k = `${x},${y},${w},${h},${white}`;
    let t = this.cut.get(k);
    if (!t) {
      t = new Texture({ source: white ? this.silhouette() : this.source, frame: new Rectangle(x, y, w, h) });
      this.cut.set(k, t);
    }
    return t;
  }
  /** 물들인 그림은 크다. 다 썼으면 그래픽 메모리에서 내린다 */
  drop() {
    for (const t of this.cut.values()) t.destroy();
    this.cut.clear(); this.source.destroy();
    if (this.image instanceof HTMLCanvasElement) this.image.width = this.image.height = 0;
  }
  /** 맞았을 때 번쩍이는 하얀 그림 */
  private silhouette() {
    if (this.whiteSource) return this.whiteSource;
    const c = document.createElement('canvas');
    c.width = this.image.width; c.height = this.image.height;
    const g = c.getContext('2d')!;
    g.drawImage(this.image, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    return (this.whiteSource = toSource(c));
  }
}
const sheets = new Map<string, Promise<Sheet>>();
export function loadSheet(path: string) {
  let s = sheets.get(path);
  if (!s) sheets.set(path, (s = loadImage(path).then((i) => new Sheet(i))));
  return s;
}

/** 글자 그림으로 작은 도트를 만든다. 색표에 없는 글자는 투명 */
export function pixels(rows: string[], colors: Record<string, string>) {
  const c = document.createElement('canvas');
  c.width = Math.max(...rows.map((r) => r.length)); c.height = rows.length;
  const g = c.getContext('2d')!;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (colors[ch]) { g.fillStyle = colors[ch]; g.fillRect(x, y, 1, 1); } }));
  return c;
}
