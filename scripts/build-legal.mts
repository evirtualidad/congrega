// Genera legal/privacidad.html y legal/terminos.html a partir de src/lib/legal.ts (misma fuente que la app).
// Uso: node --experimental-strip-types scripts/build-legal.mts   → sube la carpeta legal/ a cualquier hosting estático.
import { writeFileSync, mkdirSync } from 'node:fs';
import { LEGAL } from '../src/lib/legal.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const page = (title: string, sections: { h: string; p: string[] }[]) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Congrega</title>
<style>
:root{color-scheme:light dark;--bg:#F8F9FA;--ink:#1B1D26;--soft:#5B5F70;--acc:#6366F1}
@media (prefers-color-scheme:dark){:root{--bg:#0D0E12;--ink:#EEF0F7;--soft:#A2A6B8;--acc:#8E91FA}}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:680px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:32px;line-height:1.15;margin:0 0 8px}h2{font-size:20px;margin:36px 0 8px}
p{margin:0 0 12px;color:var(--soft)}a{color:var(--acc)}
</style></head><body><main>
<h1>${esc(title)}</h1>
${sections.map((s) => `<h2>${esc(s.h)}</h2>\n${s.p.map((x) => `<p>${esc(x)}</p>`).join('\n')}`).join('\n')}
</main></body></html>
`;

mkdirSync('legal', { recursive: true });
writeFileSync('legal/privacidad.html', page(LEGAL.privacy.title, LEGAL.privacy.sections));
writeFileSync('legal/terminos.html', page(LEGAL.terms.title, LEGAL.terms.sections));
console.log('legal/privacidad.html y legal/terminos.html generados');
