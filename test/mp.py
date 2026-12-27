# Multiplayer com vários "celulares" simulados, usando servidores locais (test/servers.mjs).
import json, pathlib, re, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT/'dist/quarteirao.html').as_uri()
CORS = {'Access-Control-Allow-Origin': '*'}
results, errors = [], []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)
DIRECT = {'peer': {'host': '127.0.0.1', 'port': 9000, 'path': '/', 'secure': False}, 'brokers': ['ws://127.0.0.1:9001'], 'iceServers': []}
RELAY = {'peer': {'host': '127.0.0.1', 'port': 9999, 'path': '/', 'secure': False}, 'brokers': ['ws://127.0.0.1:9002', 'ws://127.0.0.1:9001'], 'iceServers': [], 'directTimeout': 2500}

def handler(r):
    u = r.request.url
    if u == 'https://tiles.openfreemap.org/planet': return r.fulfill(json={'tiles': ['https://tiles.openfreemap.org/planet/t/{z}/{x}/{y}.pbf']}, headers=CORS)
    m = re.search(r'/t/(\d+)/(\d+)/(\d+)\.pbf', u)
    if m:
        f = ROOT/'test/tiles'/('%s-%s-%s.pbf' % m.groups())
        return r.fulfill(body=f.read_bytes(), headers=CORS) if f.exists() else r.fulfill(status=404, headers=CORS)
    return r.abort()

G = 'window.__game.game'
STATE = f"(()=>{{const g={G};return {{fase:g.phase,rodada:g.round,n:g.actors.length,nomes:g.actors.map(a=>a.name),times:g.actors.map(a=>a.team),eu:g.actors.indexOf(g.player)}}}})()"
GOD = "window.__god=setInterval(()=>{for(const a of window.__game.game.actors)if(a.alive)a.hp=100},30)"
# dá um tiro de teste do boneco S (índice) no boneco V, à queima-roupa
SHOOT = """([s,v,dmg])=>{const g=window.__game.game,S=g.actors[s],V=g.actors[v];
  g.fire(S,{x:V.x-0.45,y:V.y+0.9,z:V.z},{x:1,y:0,z:0},{name:'rifle',range:60,dmg})}"""

def run(p, label, net, b):
    ctxs = []
    def page(tag, **kw):
        c = b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, **kw)
        ctxs.append(c)
        pg = c.new_page()
        pg.add_init_script('window.QUARTEIRAO_NET=' + json.dumps(net))
        pg.on('pageerror', lambda e: errors.append(f'{label}/{tag}: {e}'))
        pg.route(re.compile(r'^https?://(?!127\.0\.0\.1)'), handler)
        pg.goto(PAGE)
        pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        pg.select_option('#gfx', index=0)
        return pg
    def host_room(size='2', mode='vs'):
        h = page('anfitrião')
        h.fill('#city', 'Joao Pessoa'); h.locator('#matches button').first.click()
        h.fill('#mpName', 'Ana'); h.select_option('#mpSize', size); h.select_option('#mpMode', mode); h.click('#mpHost')
        h.wait_for_function("/Sala \\w{5}/.test(document.getElementById('mpInfo').textContent)", timeout=30000)
        return h, re.search(r'Sala (\w{5})', h.inner_text('#mpInfo')).group(1)
    def join(code, nick):
        g = page(nick)
        g.fill('#mpName', nick); g.fill('#mpCode', code.lower()); g.click('#mpJoin')
        return g
    def in_lobby(h, nick): h.wait_for_function("n=>document.getElementById('mpInfo').textContent.includes(n)", arg=nick, timeout=40000)
    def playing(pg): pg.wait_for_function(G + '.running', timeout=90000)
    def live(pg): pg.wait_for_function(G + ".phase==='live'", timeout=150000)
    def idx(pg, nick): return pg.evaluate(f"n=>{G}.actors.findIndex(a=>a.name===n)", nick)
    def close():
        for c in ctxs: c.close()
        ctxs.clear()
    return page, host_room, join, in_lobby, playing, live, idx, close

srv = subprocess.Popen(['node', str(ROOT/'test/servers.mjs')], stdout=subprocess.PIPE, text=True, cwd=ROOT)
assert srv.stdout.readline().strip() == 'pronto'
ONLY = sys.argv[1:] or ['direta', 'reserva', 'sala4']
SKIP4 = 'coop' in ONLY
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])

    for label, net in (('direta', DIRECT), ('reserva', RELAY)):
        if label not in ONLY: continue
        print(f'--- rota {label} ---', flush=True)
        page, host_room, join, in_lobby, playing, live, idx, close = run(p, label, net, b)
        h, code = host_room()
        g = join(code, 'Bia'); in_lobby(h, 'Bia')
        g.wait_for_function("document.getElementById('mpInfo').textContent.includes('Conectado')", timeout=30000)
        info = g.inner_text('#mpInfo')
        check(f'{label}: convidado entra na sala pelo código (minúsculas)', 'Conectado' in info and (('reserva' in info) == (label == 'reserva')), info[:60])
        h.click('#mpGo'); playing(h); playing(g)
        a, c = h.evaluate(STATE), g.evaluate(STATE)
        check(f'{label}: os dois veem 2x2 com os mesmos nomes', a['n'] == c['n'] == 4 and c['nomes'][0] == 'Ana' and c['eu'] > 0 and a['nomes'][c['eu']] == 'Bia' and c['nomes'][c['eu']] == 'Você', f"{a['nomes']} / {c['nomes']}")
        bi = c['eu']
        check(f'{label}: em times opostos (cada um vê o próprio como Azul)', c['times'][bi] == 0 and a['times'][bi] == 1 and c['times'][0] == 1)
        h.evaluate(GOD); live(h); live(g)
        g.evaluate("window.__game.keys.add('KeyW')"); g.wait_for_timeout(1500); g.evaluate("window.__game.keys.delete('KeyW')"); g.wait_for_timeout(900)
        me = g.evaluate(f"[{G}.player.x,{G}.player.z]"); seen = h.evaluate(f"[{G}.actors[{bi}].x,{G}.actors[{bi}].z]")
        check(f'{label}: movimento do convidado aparece no anfitrião', abs(me[0]-seen[0]) < 0.6 and abs(me[1]-seen[1]) < 0.6, f'{[round(v,1) for v in me]} / {[round(v,1) for v in seen]}')
        h.evaluate("window.__game.keys.add('KeyS')"); h.wait_for_timeout(1200); h.evaluate("window.__game.keys.delete('KeyS')"); h.wait_for_timeout(900)
        me = h.evaluate(f"[{G}.player.x,{G}.player.z]"); seen = g.evaluate(f"[{G}.actors[0].x,{G}.actors[0].z]")
        check(f'{label}: movimento do anfitrião aparece no convidado', abs(me[0]-seen[0]) < 0.6 and abs(me[1]-seen[1]) < 0.6)
        throw = f"(()=>{{const x={G};x.player.grenades=1;window.__game.equip('grenade');x.player.cool=0;window.__game.input.fire=window.__game.input.firePressed=true}})()"
        g.evaluate(throw); h.wait_for_function(G + '.grenades.length>0', timeout=8000); g.evaluate('window.__game.input.fire=false')
        check(f'{label}: anfitrião vê a granada do convidado', True)
        g.wait_for_timeout(3500); h.wait_for_function(G + '.grenades.length===0', timeout=15000); g.wait_for_function(G + '.grenades.length===0', timeout=15000)
        h.evaluate(throw); g.wait_for_function(G + '.grenades.length>0', timeout=8000); h.evaluate('window.__game.input.fire=false')
        check(f'{label}: convidado vê a granada do anfitrião', True)
        g.evaluate("(()=>{const f=window.__game.fx(),t=f.tracer;window.__tr=0;f.tracer=(a,b)=>{window.__tr++;t(a,b)}})()")
        bot = next(i for i in range(1, 4) if i != bi)
        h.evaluate("i=>{const g=window.__game.game,a=g.actors[i];g.fire(a,{x:a.x,y:a.y+30,z:a.z},{x:0,y:1,z:0},{name:'smg',range:50,dmg:0})}", bot)
        g.wait_for_function('window.__tr>0', timeout=8000)
        check(f'{label}: convidado vê o rastro dos tiros dos bots', True)

        # dano: convidado acerta um bot adversário
        h.evaluate('clearInterval(window.__god)')
        foe = next(i for i, t in enumerate(g.evaluate(STATE)['times']) if t == 1 and i != 0)
        before = h.evaluate(f'[{G}.actors[{foe}].hp,{G}.actors[{foe}].armor]')
        g.evaluate(SHOOT, [bi, foe, 30])
        h.wait_for_function(f'{G}.actors[{foe}].hp<{before[0]}||!{G}.actors[{foe}].alive', timeout=8000)
        check(f'{label}: dano do convidado vale no anfitrião', True, f'{before[0]} -> {h.evaluate(f"{G}.actors[{foe}].hp")}')

        # anfitrião minimiza o app (sem desenho de tela): a partida continua
        h.evaluate(GOD)
        live(h)
        h.evaluate("(()=>{window.__raf=window.requestAnimationFrame;window.requestAnimationFrame=cb=>{window.__cb=cb;return 0};Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))})()")
        t0 = g.evaluate(G + '.roundTime'); s0 = h.evaluate(G + '.time'); h.wait_for_timeout(4000)
        s1 = h.evaluate(G + '.time'); t1 = g.evaluate(G + '.roundTime')
        check(f'{label}: anfitrião minimizado continua calculando a partida', s1 - s0 > 2.5, f'{s1-s0:.1f}s em 4s')
        check(f'{label}: convidado não fica congelado', not g.locator('#netwait').is_visible() and abs(t0 - t1) > 2, f'relógio {t0:.0f}->{t1:.0f}')
        h.evaluate("(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});window.requestAnimationFrame=window.__raf;document.dispatchEvent(new Event('visibilitychange'));requestAnimationFrame(window.__cb)})()")

        # anfitrião derruba o convidado
        h.evaluate('clearInterval(window.__god)'); live(h); live(g)
        shooter = next(i for i, t in enumerate(h.evaluate(STATE)['times']) if t != h.evaluate(f'{G}.actors[{bi}].team'))
        h.evaluate(SHOOT, [shooter, bi, 900])
        try:
            g.wait_for_function(f'!{G}.player.alive', timeout=8000); dead = True
        except Exception: dead = False
        check(f'{label}: convidado cai quando o anfitrião confirma o abate', dead)

        # fim de rodada e nova rodada sincronizados
        r = h.evaluate(G + '.round')
        h.evaluate(f"(()=>{{for(const a of {G}.actors)if(a.team===1){{a.hp=0;a.alive=false}}}})()")
        g.wait_for_function(f'{G}.round>{r}', timeout=60000)
        hs, gs = h.evaluate(G + '.score'), g.evaluate(G + '.score')
        check(f'{label}: placar e nova rodada sincronizados', hs == gs[::-1] and sum(hs) >= 1 and g.evaluate(f'{G}.player.alive'), f'{hs} / {gs}')

        # convidado sai: vira bot
        g.evaluate("document.getElementById('quit').click()")
        h.wait_for_function(f"{G}.actors.some(a=>a.name==='Bia (bot)')", timeout=15000)
        check(f'{label}: quem sai vira bot', g.evaluate(f'!{G}.running'))
        # entrada com a partida em andamento
        g2 = join(code, 'Caio'); playing(g2); h.wait_for_function(f"{G}.actors.some(a=>a.name==='Caio')", timeout=30000)
        c2 = g2.evaluate(STATE)
        check(f'{label}: dá para entrar com a partida em andamento', c2['eu'] > 0 and h.evaluate(STATE)['nomes'][c2['eu']] == 'Caio' and c2['nomes'][0] == 'Ana', str(c2['nomes']))
        # anfitrião sai: convidado volta ao menu com aviso
        h.evaluate("document.getElementById('quit').click()")
        g2.wait_for_function(f'!{G}.running', timeout=20000)
        check(f'{label}: anfitrião sai e o convidado volta ao menu com aviso', 'anfitrião' in g2.inner_text('#mpInfo'), g2.inner_text('#mpInfo'))
        close()

    if 'sala4' in ONLY:
        print('--- 4x4 com três convidados ---', flush=True)
        page, host_room, join, in_lobby, playing, live, idx, close = run(p, 'sala4', DIRECT, b)
        h, code = host_room('4', 'vs')
        gs = []
        for n in ('Bia', 'Caio', 'Duda'):
            gs.append(join(code, n)); in_lobby(h, n)
        h.click('#mpGo'); playing(h); [playing(g) for g in gs]
        a = h.evaluate(STATE)
        humans = {n: a['times'][a['nomes'].index(n)] for n in ('Bia', 'Caio', 'Duda')}
        check('4x4: oito jogadores, quatro pessoas divididas 2 a 2', a['n'] == 8 and sum(a['times']) == 4 and sorted(humans.values()) == [0, 1, 1], str(humans))
        h.evaluate(GOD); live(h); [live(g) for g in gs]
        gs[0].evaluate("window.__game.keys.add('KeyW')"); gs[0].wait_for_timeout(1500); gs[0].evaluate("window.__game.keys.delete('KeyW')"); gs[0].wait_for_timeout(1200)
        bi = gs[0].evaluate(STATE)['eu']
        me = gs[0].evaluate(f"[{G}.player.x,{G}.player.z]"); seen = gs[2].evaluate(f"[{G}.actors[{bi}].x,{G}.actors[{bi}].z]")
        check('4x4: um convidado vê o outro andar', abs(me[0]-seen[0]) < 1 and abs(me[1]-seen[1]) < 1)
        close()

        h, code = host_room('2', 'coop')
        gs = []
        for n in ('Bia', 'Caio', 'Duda'):
            gs.append(join(code, n)); in_lobby(h, n)
        extra = join(code, 'Eva')
        extra.wait_for_function("document.getElementById('mpInfo').textContent.includes('cheia')", timeout=40000)
        check('sala cheia recusa o quinto no 2x2', True)
        h.select_option('#mpSize', '4'); h.click('#mpGo'); playing(h); [playing(g) for g in gs]
        a = h.evaluate(STATE)
        check('cooperativo: amigos no mesmo time do anfitrião', a['n'] == 8 and all(a['times'][a['nomes'].index(n)] == 0 for n in ('Bia', 'Caio', 'Duda')), str(a['nomes']))
        # revanche
        h.evaluate(f"(()=>{{const g={G};g.score[0]=g.options.wins-1;g.phase='live';for(const a of g.actors)if(a.team===1){{a.hp=0;a.alive=false}}}})()")
        try:
            h.wait_for_function(G + ".phase==='over'", timeout=120000)
            [g.wait_for_function(G + ".phase==='over'", timeout=60000) for g in gs]
        except Exception:
            dump = f"(()=>{{const g={G};return JSON.stringify([g.phase,g.phaseT,g.score,g.options.wins,g.round,g.time,g.paused])}})()"
            print('DEBUG anfitrião', h.evaluate(dump), 'convidados', [g.evaluate(dump) for g in gs], errors)
        check('fim de partida chega a todos', h.evaluate(G + '.phase') == 'over' and not gs[0].locator('#again').is_visible())
        h.click('#again')
        [g.wait_for_function(G + ".phase!=='over'&&" + G + ".round===1", timeout=60000) for g in gs]
        check('revanche reinicia para todos', h.evaluate(G + '.round') == 1 and gs[0].evaluate(G + '.score') == [0, 0])
        close()
    b.close()
finally:
    srv.kill()
for e in errors[:8]: print('ERRO DE PÁGINA', e)
check('sem erros de JavaScript', not errors)
print(f'{sum(results)}/{len(results)} verificações passaram')
