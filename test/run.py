import math, pathlib, sys, re
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT/'dist/quarteirao.html').as_uri()
results = []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)

CORS = {'Access-Control-Allow-Origin': '*'}
def route(mode):
    def handler(r):
        u = r.request.url
        if mode == 'tiles' and u == 'https://tiles.openfreemap.org/planet':
            return r.fulfill(json={'tiles': ['https://tiles.openfreemap.org/planet/t/{z}/{x}/{y}.pbf']}, headers=CORS)
        m = re.search(r'/t/(\d+)/(\d+)/(\d+)\.pbf', u)
        if mode == 'tiles' and m:
            f = ROOT/'test/tiles'/('%s-%s-%s.pbf' % m.groups())
            return r.fulfill(body=f.read_bytes(), headers=CORS) if f.exists() else r.fulfill(status=404, headers=CORS)
        if mode == 'overpass' and 'interpreter' in u:
            g = lambda x, y: {'lat': -7.11509 + y/111320, 'lon': -34.8641 + x/110450}
            els = [{'type': 'way', 'geometry': [g(-300, y), g(300, y)], 'tags': {'highway': 'residential', 'name': 'Rua Overpass %d' % i}} for i, y in enumerate((-60, 0, 60))]
            els += [{'type': 'way', 'geometry': [g(x, -300), g(x, 300)], 'tags': {'highway': 'tertiary'}} for x in (-60, 60)]
            els += [{'type': 'way', 'geometry': [g(5, 8), g(25, 8), g(25, 28), g(5, 28), g(5, 8)], 'tags': {'building': 'yes', 'building:levels': '3'}}]
            return r.fulfill(json={'elements': els}, headers=CORS)
        return r.abort()
    return handler

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def open_page(mode, **kw):
        ctx = b.new_context(**({'viewport': {'width': 1280, 'height': 720}} | kw))
        pg = ctx.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route(re.compile(r'^https?://'), route(mode))
        pg.goto(PAGE)
        return ctx, pg, errors
    def start(pg, city='Joao Pessoa', **sel):
        pg.fill('#city', city); pg.locator('#matches button').first.click()
        pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        for k, v in sel.items(): pg.select_option('#' + k, v)
        pg.click('#play')
    def enter(pg):
        pg.wait_for_function('window.__game.game.running', timeout=90000)
        pg.locator('#resume').wait_for(); assert pg.inner_text('#pauseTitle') == 'Mapa pronto!'
        pg.click('#resume'); pg.wait_for_function('!window.__game.game.paused')
    running = lambda pg: pg.wait_for_function('window.__game.game.running', timeout=90000)

    ctx, pg, errors = open_page('tiles')
    pg.fill('#city', 'joao pessoa')
    check('busca sem acento acha João Pessoa', pg.locator('#matches button').first.inner_text() == 'João Pessoa – PB')
    pg.screenshot(path=str(ROOT/'test/01-menu.png'))
    start(pg); running(pg)
    check('partida espera o clique para começar', pg.evaluate('window.__game.game.paused') and pg.locator('#resume').is_visible())
    enter(pg)
    s = pg.evaluate('(()=>{const g=window.__game.game,w=g.world;return {src:g.source,names:w.names.map(n=>n.name),stats:w.stats,spawn:w.spawnCells.length,n:g.actors.length,water:w.water.reduce((a,v)=>a+v,0),tall:Math.max(...w.H),phase:g.phase}})()')
    print(s)
    check('mapa carregado do OpenFreeMap (simulado)', s['src'] == 'OpenFreeMap')
    check('nomes de rua decodificados', 'Avenida Teste Principal' in s['names'] and len(s['names']) == 6)
    check('construções do mapa + casas geradas', s['stats']['mapped'] >= 8 and s['stats']['generated'] > 30)
    check('água e prédio alto presentes', s['water'] > 500 and s['tall'] == 24)
    check('10 participantes e fase de compra', s['n'] == 10 and s['phase'] == 'buy')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=str(ROOT/'test/02-compra.png'))
    pg.evaluate('window.__game.game.player.money=16000')
    for k in ('Digit2', 'Digit4', 'Digit5'): pg.keyboard.press(k)
    pl = pg.evaluate('(({owned,armor,grenades,money,cur})=>({owned,armor,grenades,money,cur}))(window.__game.game.player)')
    check('loja por teclado compra fuzil, colete e granada', 'rifle' in pl['owned'] and pl['armor'] == 100 and pl['grenades'] == 1 and pl['money'] == 16000-2700-650-300, str(pl))
    adv = lambda secs: pg.evaluate('s=>{const {game,step}=window.__game;for(let i=0;i<s*30&&game.phase!=="over";i++)step(1/30)}', secs)
    adv(9)
    check('rodada começa após a compra', pg.evaluate('window.__game.game.phase') == 'live')
    pos = 'window.__game.game.player'
    before = pg.evaluate(f'[{pos}.x,{pos}.z]')
    pg.evaluate('window.__game.keys.add("KeyW")'); adv(1.0); pg.evaluate('window.__game.keys.delete("KeyW")')
    after = pg.evaluate(f'[{pos}.x,{pos}.z]')
    check('jogador anda', math.dist(before, after) > 2, '%.1f m' % math.dist(before, after))
    bad = pg.evaluate('''(()=>{const {game,keys,step}=window.__game,p=game.player,w=game.world;let bad=0;
      for(let n=0;n<1500;n++){if(n%45==0){keys.clear();keys.add(['KeyW','KeyA','KeyS','KeyD'][n/45%4|0]);if(n%90==0)keys.add('Space');p.yaw+=2.1}p.hp=100;step(1/30);
      for(const a of game.actors){if(!a.alive)continue;const k=Math.floor(a.z)*w.N+Math.floor(a.x);if(a.x<0||a.z<0||a.x>w.N||a.z>w.N||w.water[k]||w.H[k]>a.y+0.25)bad++}
      if(game.phase!=='live')break}keys.clear();return bad})()''')
    check('ninguém atravessa paredes, água ou bordas', bad == 0, 'violações=%d' % bad)
    pg.wait_for_timeout(600); pg.screenshot(path=str(ROOT/'test/03-jogo.png'))
    res = pg.evaluate('''(()=>{const {game,input,step}=window.__game,p=game.player,w=game.world;
      for(let i=0;i<900&&game.phase!=='live';i++)step(1/30);
      p.alive=true;p.hp=100;const foe=game.actors.find(a=>a.team===1);
      for(const a of game.actors)if(a!==p&&a!==foe){a.alive=false;a.body.visible=false}
      foe.alive=true;foe.hp=100;foe.armor=0;foe.body.visible=true;
      let yaw=null;for(let t=0;t<64&&yaw===null;t++){const y=t*Math.PI/32;let free=true;
        for(let d=0;d<=5;d+=0.25){const k=Math.floor(p.z+Math.cos(y)*d)*w.N+Math.floor(p.x+Math.sin(y)*d);if(w.H[k]>0||w.water[k])free=false}if(free)yaw=y}
      p.yaw=yaw;p.pitch=-0.09;p.recoil=0;p.y=0;p.vy=0;p.onGround=true;p.speedNow=0;p.cool=0;p.reloading=0;
      foe.x=p.x+Math.sin(yaw)*4;foe.z=p.z+Math.cos(yaw)*4;foe.y=0;foe.react=9;foe.body.position.set(foe.x,0,foe.z);foe.body.rotation.y=yaw+Math.PI;
      const hp=foe.hp,ammo=p.ammo[p.cur].mag;
      input.fire=input.firePressed=true;step(1/60);input.fire=false;
      return {hp,now:foe.hp,ammo,left:p.ammo[p.cur].mag,cur:p.cur,yaw}})()''')
    check('tiro gasta munição e causa dano', res['left'] == res['ammo'] - 1 and res['now'] < res['hp'], str(res))
    pg.wait_for_timeout(100); pg.screenshot(path=str(ROOT/'test/04-tiro.png'))
    r = pg.evaluate('(()=>{const {game,step}=window.__game,p=game.player;p.alive=true;p.hp=999;p.ammo[p.cur].mag=1;dispatchEvent(new KeyboardEvent("keydown",{code:"KeyR"}));for(let i=0;i<100;i++)step(1/30);return p.ammo[p.cur].mag})()')
    check('recarga', r == 30, str(r))
    pg.keyboard.press('KeyM'); pg.wait_for_timeout(500); pg.screenshot(path=str(ROOT/'test/05-mapa.png')); pg.keyboard.press('KeyM')
    out = pg.evaluate('''(()=>{const {game,step}=window.__game;let n=0,timeouts=0,kills=0,seen=0,t0=performance.now();
      while(game.phase!=='over'&&n<60*30*25){const ph=game.phase,rt=game.roundTime;step(1/30);n++;if(ph==='live'&&game.phase==='end'&&rt<0.1)timeouts++}
      return {phase:game.phase,score:game.score,rounds:game.round,timeouts,simSecs:Math.round(n/30),msPerStep:+((performance.now()-t0)/n).toFixed(2),kills:game.actors.reduce((a,x)=>a+x.kills,0)}})()''')
    print(out)
    check('partida completa termina com vencedor', out['phase'] == 'over' and max(out['score']) == 5)
    check('bots se encontram e lutam', out['kills'] >= 15)
    check('maioria das rodadas termina em combate, não no relógio', out['timeouts'] <= out['rounds'] / 3)
    check('tela de fim de partida aparece', pg.locator('#over').is_visible())
    pg.click('#again'); check('revanche reinicia', pg.evaluate('window.__game.game.score.join()+"/"+window.__game.game.round') == '0,0/1')
    pg.evaluate('(()=>{const {game,step}=window.__game;game.paused=false;for(let i=0;i<9*30;i++)step(1/30)})()')
    pg.wait_for_timeout(500)
    calls = pg.evaluate('window.__game.info()')
    print(calls)
    check('chamadas de desenho sob controle', calls['calls'] < 450, str(calls['calls']))
    t = pg.evaluate('(async()=>{const t0=performance.now();window.__game.build(420);return Math.round(performance.now()-t0)})()')
    check('mapa grande (420 m) monta em menos de 4 s', t < 4000, '%d ms' % t)
    pg.evaluate('(()=>{const {game,step}=window.__game;game.paused=false;game.score=[4,0];game.phase="live";for(const a of game.actors)if(a.team===1)a.alive=false;for(let i=0;i<200;i++)step(1/30)})()')
    pg.locator('#over').wait_for(); pg.wait_for_function('!document.pointerLockElement'); pg.wait_for_timeout(300)
    check('vitória encerra a partida pelo fluxo real', pg.inner_text('#overTitle') == 'Vitória!')
    pg.click('#quit2'); check('voltar ao menu', pg.locator('#menu').is_visible())
    pg.fill('#coords', '-7.1200, -34.8700'); pg.click('#play'); running(pg)
    check('coordenadas coladas definem o ponto', 'Coordenadas -7.1200' in pg.inner_text('#where'))
    check('sem erros no console (mapa principal)', not errors, str(errors[:3])); ctx.close()

    ctx, pg, errors = open_page('overpass'); start(pg); enter(pg)
    check('reserva Overpass quando o OpenFreeMap falha', pg.evaluate('window.__game.game.source').startswith('Overpass'))
    check('sem erros (reserva)', not errors, str(errors[:3])); ctx.close()

    ctx, pg, errors = open_page('down'); start(pg)
    pg.wait_for_selector('#fallback:visible', timeout=60000)
    check('sem internet: mensagem clara', 'Nenhum servidor' in pg.inner_text('#status'))
    pg.click('#fallback'); enter(pg)
    check('cidade de treino identificada como fictícia', 'fictícia' in pg.inner_text('#where'))
    check('sem erros (treino)', not errors, str(errors[:3])); ctx.close()

    ctx, pg, errors = open_page('tiles', viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
    start(pg, enemies='3', time='noite'); running(pg)
    pg.wait_for_timeout(1500)
    pg.screenshot(path=str(ROOT/'test/06-celular-compra.png'))
    pg.evaluate('(()=>{const {game,step}=window.__game;for(let i=0;i<300;i++)step(1/30)})()')
    pg.wait_for_timeout(2600)
    pg.screenshot(path=str(ROOT/'test/07-celular-noite.png'))
    check('controles de toque visíveis', pg.locator('#tFire').is_visible())
    check('sem erros (celular)', not errors, str(errors[:3])); ctx.close()
    b.close()
print('\n%d/%d testes passaram' % (sum(results), len(results)))
sys.exit(0 if all(results) else 1)
