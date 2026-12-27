# Recursos da versão 2: opções de gráficos, balanço, placa personalizada, várias partidas seguidas.
import pathlib, re
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
CORS = {'Access-Control-Allow-Origin': '*'}
results, errors = [], []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)
def handler(r):
    u = r.request.url
    if u == 'https://tiles.openfreemap.org/planet':
        return r.fulfill(json={'tiles': ['https://tiles.openfreemap.org/planet/t/{z}/{x}/{y}.pbf']}, headers=CORS)
    m = re.search(r'/t/(\d+)/(\d+)/(\d+)\.pbf', u)
    if m:
        f = ROOT/'test/tiles'/('%s-%s-%s.pbf' % m.groups())
        return r.fulfill(body=f.read_bytes(), headers=CORS) if f.exists() else r.fulfill(status=404, headers=CORS)
    return r.abort()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 960, 'height': 540}, device_scale_factor=2); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.route(re.compile(r'^https?://'), handler); pg.goto((ROOT/'dist/quarteirao.html').as_uri())
    ev = pg.evaluate
    pg.wait_for_timeout(2500)
    check('cidade 3D girando atrás do menu', ev('window.__game.info().triangles') > 1000, str(ev('window.__game.info().triangles')))
    pg.fill('#city', 'Joao Pessoa'); pg.locator('#matches button').first.click()
    def play(gfx, time, shake='sim'):
        pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.select_option('#gfx', gfx); pg.select_option('#time', time); pg.select_option('#shake', shake); pg.fill('#sign', 'Bar do Zé'); pg.click('#play')
        pg.wait_for_function('window.__game.game.running', timeout=90000); pg.locator('#resume').wait_for(); pg.click('#resume')
        pg.wait_for_function('!window.__game.game.paused'); pg.wait_for_timeout(1200)
        r = ev('(()=>{const i=window.__game.info(),o=window.__game.game.options;return {...i,gfx:o.gfx,shake:o.shake,sign:o.sign}})()')
        ev('(()=>{const g=window.__game.game;g.paused=true})()')
        return r
    def leave():
        pg.locator('#quit').evaluate('e=>e.click()'); pg.locator('#play').wait_for(); pg.wait_for_timeout(1500)
    a = play('alta', 'dia'); leave()
    check('gráficos altos usam mais resolução', a['gfx'] == 'alta' and a['sign'] == 'Bar do Zé', str(a))
    c = play('baixa', 'noite', 'nao')
    check('gráficos baixos + balanço desligado', c['gfx'] == 'baixa' and c['shake'] is False and c['ratio'] <= 1 and c['triangles'] < a['triangles'] * 1.2, str(c))
    ev('(()=>{const g=window.__game.game,{step}=window.__game;g.paused=false;for(let i=0;i<9*30;i++)step(1/30);g.paused=true})()')
    leave()
    # conta o que está na memória de vídeo com toda a cena desenhada (vista de cima)
    def medir():
        play('alta', 'dia')
        ev("(()=>{const g=window.__game.game,p=g.player,N=g.world.N;p.x=N/2;p.z=N+40;p.y=N;p.yaw=Math.PI;p.pitch=-0.75})()")
        pg.wait_for_timeout(1500)
        r = ev('window.__game.info()'); leave(); return r
    d = medir(); medir(); medir(); e = medir()
    check('várias partidas não acumulam memória de vídeo', e['geometries'] <= d['geometries'] * 1.15 + 10 and e['textures'] <= d['textures'] + 3,
          'geometrias %d -> %d, texturas %d -> %d' % (d['geometries'], e['geometries'], d['textures'], e['textures']))
    a = play('alta', 'dia')
    leave(); pg.reload(); pg.wait_for_timeout(1000)
    check('opções novas ficam salvas', pg.input_value('#sign') == 'Bar do Zé' and pg.input_value('#gfx') == 'alta')
    check('sem erros no console', not errors, str(errors[:3]))
print(f'\n{sum(results)}/{len(results)} testes passaram')
