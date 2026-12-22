import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** 받은 자리에서 바로 열리는 파일 하나를 만든다. 스크립트, 글꼴, 그림, 소리를 모두 HTML 안에 넣는다 */
function oneFile(): Plugin {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return {
    name: 'one-file',
    enforce: 'post',
    // 비트가 빈 자리를 다 채운 다음에 합친다
    generateBundle: { order: 'post', handler(_, bundle) {
      const files = Object.values(bundle), page = files.find((f) => f.fileName === 'index.html');
      if (page?.type !== 'asset') throw new Error('index.html 이 없다');
      const assets = Object.fromEntries(walk('public/assets').filter((f) => /\.(png|mp3|json)$/.test(f)).map((f) => [relative('public/assets', f), readFileSync(f).toString('base64')]));
      let html = String(page.source);
      for (const f of files) {
        if (f.type === 'chunk') html = html.replace(/<script type="module"[^>]*><\/script>/, '').replace('</body>', () => `<script>globalThis.__ASSETS__=${JSON.stringify(assets)}</script>\n<script type="module">${f.code.replace(/<\/script/g, '<\\/script')}</script>\n</body>`);
        else if (f.fileName.endsWith('.css')) html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`);
        delete bundle[f.fileName];
      }
      if (html.includes('__VITE_')) throw new Error('아직 채워지지 않은 자리가 남았다');
      mkdirSync('dist-one', { recursive: true });
      writeFileSync('dist-one/asteria.html', html);
    } },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'one' ? [oneFile()] : [],
  publicDir: mode === 'one' ? false : 'public',
  build: mode === 'one' ? { outDir: 'dist-one', assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { codeSplitting: false } } } : { target: 'es2022', assetsDir: 'code', chunkSizeWarningLimit: 900 },
}));
