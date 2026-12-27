# Tela de celular: menu, botão voltar, aviso de deitar, privacidade. Também grava as capturas da loja.
import pathlib, re
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT/'dist/quarteirao.html').as_uri()
results, errors = [], []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def page(w, h, dsf=2, init=None):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dsf, has_touch=True, is_mobile=True)
        pg = c.new_page()
        if init: pg.add_init_script(init)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.route(re.compile(r'^https?://'), lambda r: r.abort())
        pg.goto(PAGE); pg.wait_for_timeout(1200)
        return pg
    inview = lambda pg, sel: pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.width>0}", sel)
    for w, h in ((844, 390), (740, 360), (667, 375), (932, 430), (568, 320)):
        pg = page(w, h)
        check(f'menu {w}x{h}: JOGAR visível sem rolar', inview(pg, '#play'))
        check(f'menu {w}x{h}: sem rolagem lateral', pg.evaluate("document.getElementById('menu').scrollWidth<=innerWidth"))
        if w == 844:
            pg.screenshot(path=str(ROOT/'test/m1-menu.png'))
            pg.click('#optMore summary'); check('opções abrem com um toque', pg.locator('#enemies').is_visible())
            pg.click('#mpBox summary'); pg.locator('#mpHost').scroll_into_view_if_needed(); check('multiplayer abre com um toque', pg.locator('#mpHost').is_visible())
            pg.wait_for_timeout(400); check('botões da sala ficam à vista acima do JOGAR', pg.evaluate("(()=>{const a=document.getElementById('mpHost').getBoundingClientRect(),b=document.getElementById('play').getBoundingClientRect();return a.top>=0&&a.bottom<=b.top})()"))
            pg.screenshot(path=str(ROOT/'test/m2-menu-mp.png'))
            pg.locator('#privacyOpen').scroll_into_view_if_needed(); pg.click('#privacyOpen')
            check('política de privacidade abre no jogo', pg.locator('#privacy').is_visible() and 'privacidade' in pg.inner_text('#privacy').lower())
            check('botão voltar fecha a privacidade', pg.evaluate('window.__game.back()') and not pg.locator('#privacy').is_visible())
            check('no menu, voltar fecha o app', pg.evaluate('window.__game.back()') is False)
        pg.context.close()
    pg = page(960, 540)
    pg.fill('#city', 'Joao Pessoa'); pg.locator('#matches button').first.click(); pg.click('#play')
    pg.locator('#fallback').wait_for(state='visible', timeout=120000); pg.click('#fallback')
    pg.wait_for_function('window.__game.game.running', timeout=120000)
    check('no celular a partida começa direto', not pg.evaluate('window.__game.game.paused'))
    pg.wait_for_timeout(1500)
    check('loja da rodada aberta; voltar fecha a loja', pg.evaluate('window.__game.back()') and pg.evaluate('!window.__game.game.paused'))
    check('voltar pausa', pg.evaluate('window.__game.back()') and pg.evaluate('window.__game.game.paused'))
    check('voltar de novo continua', pg.evaluate('window.__game.back()') and not pg.evaluate('window.__game.game.paused'))
    hide = "h=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});document.dispatchEvent(new Event('visibilitychange'))}"
    pg.evaluate(hide, True); check('minimizar pausa a partida solo', pg.evaluate('window.__game.game.paused')); pg.evaluate(hide, False); pg.evaluate('window.__game.back()')
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(600)
    check('em pé aparece o aviso para deitar', pg.locator('#rotate').is_visible()); pg.screenshot(path=str(ROOT/'test/m3-em-pe.png'))
    pg.set_viewport_size({'width': 960, 'height': 540}); pg.wait_for_timeout(600)
    check('deitado o aviso some', not pg.locator('#rotate').is_visible())
    pg.context.close()

    # capturas para a loja (cidade de treino, fictícia), 1920x1080
    pg = page(960, 540)
    def shot(name): pg.screenshot(path=str(ROOT/'store'/name))
    shot('captura-1-menu.png')
    pg.fill('#city', 'Joao Pessoa'); pg.locator('#matches button').first.click(); pg.click('#play')
    pg.locator('#fallback').wait_for(state='visible', timeout=120000); pg.click('#fallback')
    pg.wait_for_function('window.__game.game.running', timeout=120000)
    pg.wait_for_timeout(2500); shot('captura-2-loja.png')
    pg.evaluate("""(()=>{const {game,step}=window.__game,p=game.player;p.money=16000;window.__game.buy('rifle');
      for(let i=0;i<30*9&&game.phase!=='live';i++)step(1/30)})()""")
    # aproxima a câmera dos adversários para a captura
    pg.evaluate("""(()=>{const {game,step}=window.__game,p=game.player,w=game.world;
      const free=(x,z)=>{const k=Math.floor(z)*w.N+Math.floor(x);return x>2&&z>2&&x<w.N-2&&z<w.N-2&&!w.H[k]&&!w.water[k]};
      for(let tries=0;tries<400;tries++){const x=20+Math.random()*(w.N-40),z=20+48*((Math.random()*4)|0);
        let ok=true;for(let d=0;d<=16;d++)if(!free(x+d,z))ok=false;
        if(!ok)continue;p.x=x;p.z=z;p.y=0;p.yaw=Math.PI/2;p.pitch=-0.03;
        const foes=game.actors.filter(a=>a.team===1&&a.alive).slice(0,3);
        foes.forEach((a,i)=>{a.x=x+7+i*3.5;a.z=z+[-1.6,1.7,0.3][i];a.y=0;a.yaw=-Math.PI/2;a.react=99;a.cool=99;a.body.position.set(a.x,0,a.z);a.body.rotation.set(0,a.yaw,0)});
        return true}return false})()""")
    pg.wait_for_timeout(900); shot('captura-3-combate.png')
    pg.evaluate("window.__game.input.fire=window.__game.input.firePressed=true"); pg.wait_for_timeout(350); pg.wait_for_timeout(1)
    pg.evaluate("window.__game.input.fire=false")
    pg.click('#tMap', force=True); pg.wait_for_timeout(900); shot('captura-4-mapa.png')
    b.close()
for e in errors[:5]: print('ERRO', e)
check('sem erros de JavaScript', not errors)
print(f'{sum(results)}/{len(results)} verificações passaram')
