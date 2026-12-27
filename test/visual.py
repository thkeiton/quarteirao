import pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT/'test/visual'; OUT.mkdir(exist_ok=True)
CORS = {'Access-Control-Allow-Origin': '*'}
def handler(r):
    u = r.request.url
    if u == 'https://tiles.openfreemap.org/planet':
        return r.fulfill(json={'tiles': ['https://tiles.openfreemap.org/planet/t/{z}/{x}/{y}.pbf']}, headers=CORS)
    m = re.search(r'/t/(\d+)/(\d+)/(\d+)\.pbf', u)
    if m:
        f = ROOT/'test/tiles'/('%s-%s-%s.pbf' % m.groups())
        return r.fulfill(body=f.read_bytes(), headers=CORS) if f.exists() else r.fulfill(status=404, headers=CORS)
    return r.abort()
times = sys.argv[1:] or ['dia', 'tarde', 'noite']
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for time in times:
        ctx = b.new_context(viewport={'width': 1280, 'height': 720}); pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.route(re.compile(r'^https?://'), handler); pg.goto((ROOT/'dist/quarteirao.html').as_uri())
        pg.fill('#city', 'Joao Pessoa'); pg.locator('#matches button').first.click(); pg.select_option('#time', time)
        pg.fill('#sign', 'Bar do Zé'); pg.click('#play')
        pg.wait_for_function('window.__game.game.running', timeout=90000); pg.locator('#resume').wait_for(); pg.click('#resume')
        pg.wait_for_function('!window.__game.game.paused')
        ev = pg.evaluate
        shot = lambda n: (pg.wait_for_timeout(700), pg.screenshot(path=str(OUT/f'{time}-{n}.png')))
        ev('''(()=>{const {game,step}=window.__game;for(let i=0;i<9*30;i++)step(1/30);game.paused=true;document.getElementById('pause').hidden=true;
          window.__p={x:game.player.x,z:game.player.z,yaw:game.player.yaw};})()''')
        ev('''(()=>{const g=window.__game.game,p=g.player,N=g.world.N;p.x=N/2+34;p.z=N/2+34;p.y=34;p.yaw=Math.PI*1.25;p.pitch=-0.72})()''')
        shot('aereo')
        # inimigo de frente, a poucos metros
        ev('''(()=>{const g=window.__game.game,p=g.player,q=window.__p;p.x=q.x;p.z=q.z;p.y=0;p.yaw=q.yaw;p.pitch=-0.03;
          const foes=g.actors.filter(a=>a.team===1),mates=g.actors.filter(a=>a.team===0&&!a.isPlayer);
          [[foes[0],5,-1],[foes[1],7,1.6],[mates[0],4,2.2]].forEach(([a,d,s])=>{a.alive=true;a.x=p.x+Math.sin(p.yaw)*d-Math.cos(p.yaw)*s;a.z=p.z+Math.cos(p.yaw)*d+Math.sin(p.yaw)*s;a.y=0;a.body.position.set(a.x,0,a.z);a.body.rotation.y=p.yaw+Math.PI;a.body.visible=true})})()''')
        shot('bonecos')
        if time == 'dia':
            for w in ('knife', 'pistol', 'smg', 'rifle', 'sniper'):
                ev('w=>{const g=window.__game.game;g.player.owned=["knife","pistol",w];const m={knife:[0,0],pistol:[15,60],smg:[30,120],rifle:[30,90],sniper:[5,20]}[w];if(m[0])g.player.ammo[w]={mag:m[0],res:m[1]};window.__game.equip(w)}', w)
                ev('(()=>{const g=window.__game.game;g.paused=false;for(let i=0;i<2;i++);})()')
                pg.wait_for_timeout(900); shot('arma-' + w)
                ev('window.__game.game.paused=true')
            ev('(()=>{const g=window.__game.game;g.player.owned=["knife","pistol","rifle"];g.player.ammo.rifle={mag:30,res:90};window.__game.equip("rifle")})()')
            # abate com números de dano e anúncio
            aim = """d=>{const {game,input,step}=window.__game;game.paused=false;game.phase='live';game.phaseT=60;const p=game.player,q=window.__p;p.hp=100;p.cool=0;p.reloading=0;p.x=q.x;p.z=q.z;p.y=0;p.yaw=q.yaw;
              const foes=game.actors.filter(a=>a.team===1);const f=foes[d];for(const a of game.actors)if(!a.isPlayer&&a!==f){a.alive=a.team===1&&a!==f;a.body.visible=false;a.x=2;a.z=2}
              f.alive=true;f.hp=60;f.x=p.x+Math.sin(p.yaw)*5;f.z=p.z+Math.cos(p.yaw)*5;f.y=0;f.body.visible=true;f.body.position.set(f.x,0,f.z);f.body.rotation.set(0,p.yaw+Math.PI,0);f.deadT=undefined;
              p.pitch=Math.atan2(1.15-1.6,5);input.fire=true;for(let i=0;i<14;i++){p.hp=100;f.x=p.x+Math.sin(p.yaw)*5;f.z=p.z+Math.cos(p.yaw)*5;p.pitch=Math.atan2(1.15-1.6,5);step(1/60)};input.fire=false;game.paused=true;return {dano:document.querySelectorAll('#numbers b').length,anuncio:document.getElementById('announceTitle').textContent}}"""
            ev(aim, 0); print(ev(aim, 1))
            pg.wait_for_timeout(250); pg.screenshot(path=str(OUT/f'{time}-abate.png'))
            ev("""(()=>{const {game,input,step}=window.__game;game.paused=false;game.phase='live';game.phaseT=60;const p=game.player;p.hp=25;p.pitch=-0.16;p.grenades=1;p.cool=0;
              window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG'}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyG'}));
              for(let i=0;i<60;i++){p.hp=25;step(1/60)};input.firePressed=true;input.fire=true;step(1/60);input.fire=false;input.firePressed=false;for(let i=0;i<123;i++){p.hp=25;step(1/60)};game.paused=true})()""")
            pg.wait_for_timeout(30); pg.screenshot(path=str(OUT/f'{time}-granada.png'))
            ev('(()=>{const g=window.__game.game,p=g.player;p.owned=["knife","pistol","sniper"];window.__game.equip("sniper");p.pitch=0;g.paused=false;window.__game.input.aim=true;p.hp=100})()')
            pg.wait_for_timeout(700); pg.screenshot(path=str(OUT/f'{time}-luneta.png'))
        print(time, ev('window.__game.info()'), flush=True)
        ctx.close()
print('erros:', errors)
