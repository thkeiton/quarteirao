# Anúncios: finge o app Android e o complemento do AdMob, e confere o fluxo de fim de partida.
import pathlib, re, json
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT/'dist/quarteirao.html').as_uri()
IDS = json.loads((ROOT/'admob.json').read_text())
results, errors = [], []
def check(name, ok, extra=''):
    results.append(bool(ok)); print(('OK   ' if ok else 'FALHA'), name, extra, flush=True)

MOCK = """
window.__cfg = Object.assign({consent:'ok', can:true, load:true, show:'ok', real:false}, %s);
window.__calls = []; window.__skip = 0;
const _now = performance.now.bind(performance); performance.now = () => _now() + window.__skip;
if (window.__cfg.real) { const f = window.fetch; window.fetch = (u, o) => u === 'anuncios.json' ? Promise.resolve(new Response('{"teste":false}')) : f(u, o); }
const listeners = {};
window.__emit = name => (listeners[name] || []).forEach(cb => cb({}));
const names = ['requestConsentInfo','showConsentForm','showPrivacyOptionsForm','initialize','prepareInterstitial','showInterstitial','removeListener','exitApp'];
const methods = [...names.map(name => ({ name, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }];
window.androidBridge = { postMessage() {} };
window.Capacitor = {
  PluginHeaders: [{ name: 'AdMob', methods }, { name: 'App', methods }],
  nativeCallback(plugin, method, opts, cb) { (listeners[opts.eventName] ||= []).push(cb); return String(Math.random()); },
  nativePromise(plugin, method, opts) {
    const c = window.__cfg; window.__calls.push([method, opts]);
    if (method === 'requestConsentInfo') return c.consent === 'ok' ? Promise.resolve({ status: 'REQUIRED', isConsentFormAvailable: true, canRequestAds: false, privacyOptionsRequirementStatus: 'UNKNOWN' }) : Promise.reject(new Error('no form'));
    if (method === 'showConsentForm') return Promise.resolve({ status: 'OBTAINED', canRequestAds: c.can, privacyOptionsRequirementStatus: 'REQUIRED' });
    if (method === 'prepareInterstitial') return c.load ? Promise.resolve({ adUnitId: opts.adId }) : Promise.reject(new Error('no fill'));
    if (method === 'showInterstitial') return c.show === 'error' ? Promise.reject(new Error('expired')) : Promise.resolve();
    return Promise.resolve();
  },
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def page(cfg=None, mock=True):
        c = b.new_context(viewport={'width': 960, 'height': 540}, has_touch=True, is_mobile=True)
        pg = c.new_page()
        if mock: pg.add_init_script(MOCK % json.dumps(cfg or {}))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.route(re.compile(r'^https?://'), lambda r: r.abort())
        pg.goto(PAGE); pg.wait_for_timeout(1200)
        return pg
    def play(pg):
        pg.fill('#city', 'Joao Pessoa'); pg.locator('#matches button').first.click(); pg.click('#play')
        pg.locator('#fallback').wait_for(state='visible', timeout=120000); pg.click('#fallback')
        pg.wait_for_function('window.__game.game.running', timeout=120000)
    calls = lambda pg, m: [o for n, o in pg.evaluate('window.__calls') if n == m]
    # fim de partida pelo caminho real: rodada decisiva acabando
    FINISH = "(()=>{const {game,step}=window.__game;game.score[0]=game.options.wins;game.phase='end';game.phaseT=0;step(1/60)})()"
    def end(pg, later=True):
        if later: pg.evaluate('window.__skip+=61000')
        pg.evaluate(FINISH)
    locked = lambda pg: pg.evaluate("[document.getElementById('again').disabled,document.getElementById('quit2').disabled,!document.getElementById('adNote').hidden]")
    free, held = [False, False, False], [True, True, True]

    pg = page()
    check('pede consentimento e mostra o formulário', calls(pg, 'requestConsentInfo') and calls(pg, 'showConsentForm'))
    init = calls(pg, 'initialize')
    check('inicia o AdMob com classificação Teen', init and init[0]['maxAdContentRating'] == 'Teen')
    prep = calls(pg, 'prepareInterstitial')
    check('carrega o seu bloco em modo de teste', len(prep) == 1 and prep[0]['adId'] == IDS['interstitial'] and prep[0]['isTesting'] is True)
    pg.locator('#adsOptions').scroll_into_view_if_needed()
    check('botão "Opções de anúncios" aparece', pg.locator('#adsOptions').is_visible()); pg.click('#adsOptions')
    check('e abre o formulário de privacidade', len(calls(pg, 'showPrivacyOptionsForm')) == 1)
    play(pg); check('nenhum anúncio ao começar', not calls(pg, 'showInterstitial'))
    end(pg)
    check('fim de partida trava os botões', locked(pg) == held)
    check('voltar não sai antes do anúncio', pg.evaluate('window.__game.back()') and pg.locator('#over').is_visible())
    pg.wait_for_timeout(2200); check('abre o anúncio depois do placar', len(calls(pg, 'showInterstitial')) == 1)
    pg.evaluate("window.__emit('interstitialAdShowed')"); pg.wait_for_timeout(4500)
    check('botões continuam travados com o anúncio aberto', locked(pg) == held)
    pg.evaluate("window.__emit('interstitialAdDismissed')"); pg.wait_for_timeout(200)
    check('fechou o anúncio: botões liberados', locked(pg) == free)
    check('já carrega o próximo', len(calls(pg, 'prepareInterstitial')) == 2)
    pg.click('#again'); pg.wait_for_function("window.__game.game.phase==='buy'"); check('revanche funciona depois do anúncio', not pg.locator('#over').is_visible())
    end(pg, later=False); pg.wait_for_timeout(2000)
    check('menos de 1 minuto depois: sem anúncio e sem travar', locked(pg) == free and len(calls(pg, 'showInterstitial')) == 1)
    pg.evaluate("window.__cfg.show='error'"); end(pg); pg.wait_for_timeout(2200)
    check('erro ao abrir libera os botões', locked(pg) == free and len(calls(pg, 'showInterstitial')) == 2)
    pg.evaluate("window.__cfg.show='ok'"); end(pg); pg.wait_for_timeout(7500)
    check('anúncio que não abre: libera sozinho', locked(pg) == free and len(calls(pg, 'showInterstitial')) == 3)
    n = len(calls(pg, 'showInterstitial')); pg.evaluate('window.__skip+=61000')
    travou = pg.evaluate(FINISH.replace('})()', ';const q=document.getElementById("quit2"),t=q.disabled;q.disabled=false;q.click();return t})()'))
    check('saiu antes do anúncio (ex.: conexão caiu): nada abre no menu', travou and len(calls(pg, 'showInterstitial')) == n and pg.locator('#menu').is_visible() and locked(pg) == free)
    pg.context.close()

    pg = page({'load': False}); play(pg); end(pg); pg.wait_for_timeout(1800)
    check('sem anúncio disponível: tela final livre', locked(pg) == free and not calls(pg, 'showInterstitial')); pg.context.close()
    pg = page({'consent': 'erro'}); check('APK de teste: mostra anúncio de teste mesmo sem a mensagem criada', calls(pg, 'initialize') and calls(pg, 'prepareInterstitial')); pg.context.close()
    pg = page({'consent': 'erro', 'real': True}); check('app da loja: sem consentimento resolvido, não pede anúncio', not calls(pg, 'initialize') and not calls(pg, 'prepareInterstitial')); pg.context.close()
    pg = page({'real': True}); prep = calls(pg, 'prepareInterstitial'); check('app da loja: anúncio de verdade', prep and prep[0]['isTesting'] is False); pg.context.close()
    pg = page({'can': False, 'real': True}); check('Google diz que não pode: não inicia', not calls(pg, 'initialize')); pg.context.close()

    pg = page(mock=False); play(pg); end(pg); pg.wait_for_timeout(1800)
    check('no navegador não existe anúncio', locked(pg) == free and not pg.locator('#adsOptions').is_visible()); pg.context.close()
    b.close()
check('sem erros de página', not errors, errors[:3])
print(f'{sum(results)}/{len(results)}')
