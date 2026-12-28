import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';

const json = f => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const ufs = Object.fromEntries(json('data/estados.json').map(e => [e.codigo_uf, e.uf]));
const cities = json('data/municipios.json').map(m => [m.nome, ufs[m.codigo_uf], +m.latitude.toFixed(5), +m.longitude.toFixed(5), m.capital]);

const citiesPlugin = {
  name: 'cities',
  setup(b) {
    b.onResolve({ filter: /^virtual:cities$/ }, a => ({ path: a.path, namespace: 'cities' }));
    b.onLoad({ filter: /.*/, namespace: 'cities' }, () => ({ contents: JSON.stringify(cities), loader: 'json' }));
  },
};

const out = await esbuild.build({ metafile: true, entryPoints: ['src/game.js'], bundle: true, format: 'iife', write: false, plugins: [citiesPlugin],
  charset: 'utf8', minify: true, legalComments: 'inline', target: 'es2020' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
// lista de licenças montada a partir do que realmente entrou no arquivo
const libs = [...new Set(Object.keys(out.metafile.inputs).filter(f => f.includes('node_modules/'))
  .map(f => f.split('node_modules/').pop().split('/').slice(0, f.split('node_modules/').pop().startsWith('@') ? 2 : 1).join('/')))].sort();
const license = name => {
  const dir = 'node_modules/' + name, file = readdirSync(dir).find(f => /^licen[cs]e/i.test(f));
  const pkg = json(dir + '/package.json');
  return `===== ${name} (${pkg.license}) =====\n${file ? readFileSync(dir + '/' + file, 'utf8') : 'Licença ' + pkg.license}\n`;
};
const licenses = libs.map(license).join('\n') + '\n===== kelvins/municipios-brasileiros =====\n' + readFileSync('data/LICENSE-municipios', 'utf8');
const notice = `<!-- Inclui ${libs.join(', ')} e kelvins/municipios-brasileiros. Licenças em LICENCAS.txt -->\n`;
// e-mail de contato da política de privacidade: basta editar docs/contato.txt
mkdirSync('docs', { recursive: true });
if (!existsSync('docs/contato.txt')) writeFileSync('docs/contato.txt', '[SEU E-MAIL DE CONTATO]\n');
const contact = readFileSync('docs/contato.txt', 'utf8').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;');
const privacy = readFileSync('src/privacy.html', 'utf8').replace('[SEU E-MAIL DE CONTATO]', () => contact);
const html = readFileSync('src/index.html', 'utf8').replace('/*__PRIVACY__*/', () => privacy).replace('/*__BUNDLE__*/', () => js).replace('<head>', () => notice + '<head>');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/quarteirao.html', html);
writeFileSync('dist/LICENCAS.txt', licenses);
// site para o GitHub Pages e conteúdo do aplicativo
mkdirSync('www', { recursive: true });
writeFileSync('www/index.html', html);
// anúncios de verdade no app da loja; o APK de teste troca este arquivo (scripts/android-setup.mjs)
writeFileSync('www/anuncios.json', '{"teste":false}\n');
const page = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacidade — Quarteirão</title><style>body{font-family:sans-serif;max-width:640px;margin:24px auto;padding:0 16px;line-height:1.6}</style></head><body>${privacy}</body></html>`;
writeFileSync('www/privacidade.html', page);
// docs/ é a pasta que o GitHub Pages publica; a página lê o e-mail na hora, sem precisar recompilar
writeFileSync('docs/index.html', html);
writeFileSync('docs/privacidade.html', page.replace('</body>', "<script>fetch('contato.txt').then(r=>r.ok?r.text():'').then(t=>{if(t.trim())document.getElementById('contato').textContent=t.trim()}).catch(()=>{})</script></body>"));
writeFileSync('docs/LICENCAS.txt', licenses);
writeFileSync('docs/.nojekyll', '');
console.log(`dist/quarteirao.html ${(html.length / 1024).toFixed(0)} KB, ${cities.length} cidades`);
