# Casos extremos: eventos reais de mouse/teclado, mapas densos, quase só água, sem ruas, bloco vazio.
import pathlib, re, sys, importlib.util
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT/'dist/quarteirao.html').as_uri()
CORS = {'Access-Control-Allow-Origin': '*'}
results = []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)
def g(x, y): return {'lat': -7.11509 + y/111320, 'lon': -34.8641 + x/110450}
def way(pts, tags): return {'type': 'way', 'geometry': [g(*p) for p in pts], 'tags': tags}
def box(x, y, w, h): return [(x, y), (x+w, y), (x+w, y+h), (x, y+h), (x, y)]
roads = [way([(-300, v), (300, v)], {'highway': 'residential', 'name': 'Rua %d' % v}) for v in range(-140, 141, 28)] + \
        [way([(v, -300), (v, 300)], {'highway': 'residential'}) for v in range(-140, 141, 35)]
CASES = {
  'denso': roads + [way(box(x, y, 9, 9), {'building': 'yes'}) for x in range(-150, 150, 11) for y in range(-150, 150, 11)],
  'agua': [way(box(-400, -400, 800, 790), {'natural': 'water'}), way([(-10, -300), (-10, 300)], {'highway': 'path'})],
  'semruas': [],
  'umarua': [way([(-300, 0), (300, 0)], {'highway': 'primary', 'name': 'Rodovia Única'})],
}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    def open_case(name):
        pg = b.new_page(viewport={'width': 1280, 'height': 720}); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        def h(r):
            u = r.request.url
            if name == 'vazio':
                if u.endswith('/planet'): return r.fulfill(json={'tiles': ['https://x.test/{z}/{x}/{y}.pbf']}, headers=CORS)
                return r.fulfill(body=b'', headers=CORS)
            if 'interpreter' in u: return r.fulfill(json={'elements': CASES[name]}, headers=CORS)
            return r.abort()
        pg.route(re.compile(r'^https?://'), h); pg.goto(PAGE)
        pg.fill('#city', 'João Pessoa'); pg.locator('#matches button').first.click(); pg.click('#play')
        return pg, errors

    for name in ('semruas', 'vazio'):
        pg, errors = open_case(name); pg.wait_for_selector('#fallback:visible', timeout=60000)
        check(f'{name}: avisa que não há ruas', 'não tem ruas' in pg.inner_text('#status') and not errors, pg.inner_text('#status')[:60]); pg.close()
    pg, errors = open_case('agua'); pg.wait_for_selector('#fallback:visible', timeout=60000)
    check('quase só água: recusa com explicação', 'pouco espaço' in pg.inner_text('#status') and not errors); pg.close()

    for name in ('umarua', 'denso'):
        pg, errors = open_case(name); pg.locator('#resume').wait_for(timeout=60000)
        pg.click('#resume')
        sim = pg.evaluate('''(()=>{const {game,step}=window.__game;game.paused=true;let n=0,t0=performance.now();
          while(game.phase!=='over'&&n<30*900){step(1/30);n++}
          return {phase:game.phase,score:game.score,rounds:game.round,kills:game.actors.reduce((a,x)=>a+x.kills,0),ms:(performance.now()-t0)/n,stats:game.world.stats}})()''')
        check(f'{name}: partida completa só com bots', sim['phase'] == 'over' and not errors, str(sim)); pg.close()

    # controles reais
    pg, errors = open_case('denso'); pg.locator('#resume').wait_for(timeout=60000); pg.click('#resume')
    pg.wait_for_function('window.__game.game.phase==="live"', timeout=60000)
    st = lambda: pg.evaluate('(()=>{const {game}=window.__game,p=game.player;return {x:p.x,z:p.z,yaw:p.yaw,y:p.y,cur:p.cur,mag:p.ammo[p.cur]?.mag,paused:game.paused,lock:!!document.pointerLockElement}})()')
    pg.evaluate('window.__game.game.player.hp=1e9')
    a = st(); pg.mouse.move(640, 360); pg.mouse.down(); pg.mouse.move(740, 360, steps=5); pg.wait_for_timeout(500); pg.mouse.up(); c = st()
    check('mouse atira', c['mag'] < a['mag'], f"{a['mag']} -> {c['mag']} trava={c['lock']}")
    check('mouse gira a visão', abs(c['yaw'] - a['yaw']) > 0.02, '%.3f' % (c['yaw'] - a['yaw']))
    a = st(); pg.keyboard.down('KeyW'); pg.wait_for_timeout(900); pg.keyboard.down('KeyD'); pg.wait_for_timeout(900); pg.keyboard.up('KeyW'); pg.keyboard.up('KeyD'); c = st()
    check('teclado anda', abs(a['x']-c['x']) + abs(a['z']-c['z']) > 0.5)
    pg.keyboard.press('Digit3'); check('tecla 3 puxa a faca', st()['cur'] == 'knife')
    pg.keyboard.press('KeyQ'); check('Q volta para a arma anterior', st()['cur'] == 'pistol')
    pg.keyboard.down('Tab'); check('Tab mostra o placar', pg.locator('#board').is_visible()); pg.screenshot(path=str(ROOT/'test/09-placar.png')); pg.keyboard.up('Tab')
    pg.evaluate('document.exitPointerLock()'); pg.wait_for_timeout(200)
    check('soltar o mouse pausa o jogo', st()['paused'])
    pg.keyboard.press('KeyP'); pg.wait_for_timeout(400); first = st()['paused']
    pg.keyboard.press('KeyP'); pg.wait_for_timeout(400); second = st()['paused']
    check('P continua e pausa', first is False and second is True, f'{first} {second}')
    check('sem erros (controles)', not errors, str(errors[:3])); pg.close()
    b.close()
print('\n%d/%d testes passaram' % (sum(results), len(results)))
sys.exit(0 if all(results) else 1)
