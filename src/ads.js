// Anúncio de tela cheia (AdMob) entre uma partida e outra. Só existe no aplicativo Android:
// no navegador nada daqui faz efeito. Os códigos da sua conta ficam em admob.json.
import { Capacitor } from '@capacitor/core';
import { AdMob, InterstitialAdPluginEvents as Ad, MaxAdContentRating } from '@capacitor-community/admob';
import ids from '../admob.json';

const native = Capacitor.isNativePlatform();
const WAIT = 1500;    // tempo para ver o placar antes do anúncio
const GAP = 60000;    // intervalo mínimo entre dois anúncios
const GIVE_UP = 5000; // se o anúncio não abrir nesse tempo, libera os botões

let hooks, testing = true, started = false, starting = false, ready = false, loading = false;
let last = -GAP, job = null;

function load() {
  if (!started || ready || loading) return;
  loading = true;
  AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: testing })
    .then(() => { ready = true; })
    .catch(e => console.warn('Anúncio não carregou:', e?.message))
    .finally(() => { loading = false; });
}

// consentimento primeiro (LGPD/Europa); os anúncios só ligam se o Google disser que pode
async function start() {
  if (started || starting) return;
  starting = true;
  try {
    let allowed = testing; // o APK de teste mostra anúncio de teste mesmo sem a mensagem pronta
    try {
      let info = await AdMob.requestConsentInfo();
      if (info.status === 'REQUIRED' && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
      allowed = info.canRequestAds;
      hooks.privacy(info.privacyOptionsRequirementStatus === 'REQUIRED');
    } catch (e) { console.warn('Consentimento indisponível:', e?.message); }
    if (!allowed) return;
    await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.Teen });
    started = true;
    load();
  } catch (e) { console.warn('AdMob não iniciou:', e?.message); }
  finally { starting = false; }
}

function release() {
  if (!job) return;
  const { lock, timers } = job;
  job = null;
  timers.forEach(clearTimeout);
  lock(false);
}

// o anúncio saiu da tela (ou nem chegou a abrir)
function closed() {
  release();
  hooks.resume();
  load();
}

function show(mine) {
  if (job !== mine) return;
  if (document.hidden) return release(); // nunca abrir anúncio com o app minimizado
  ready = false;
  hooks.suspend();
  mine.timers.push(setTimeout(() => { if (job === mine && !mine.shown) closed(); }, GIVE_UP));
  AdMob.showInterstitial().catch(() => { if (job === mine) closed(); });
}

export const ads = {
  // suspend/resume: param o som do jogo; privacy: mostra o botão "Opções de anúncios"
  async init(h) {
    hooks = h;
    if (!native) return;
    // o APK de teste traz este arquivo com teste = true; o da loja, com false
    try { testing = (await (await fetch('anuncios.json')).json()).teste !== false; } catch { testing = true; }
    await AdMob.addListener(Ad.Showed, () => { last = performance.now(); if (job) job.shown = true; });
    await AdMob.addListener(Ad.Dismissed, closed);
    await AdMob.addListener(Ad.FailedToShow, closed);
    await start();
  },
  // fim de partida: lock(true) trava os botões da tela final até o anúncio fechar
  matchEnd(lock) {
    if (!native) return;
    release();
    if (!started) return void start();
    if (!ready) return load();
    if (performance.now() - last < GAP) return;
    const mine = job = { lock, timers: [], shown: false };
    lock(true);
    mine.timers.push(setTimeout(() => show(mine), WAIT));
  },
  cancel: release, // outra partida começou ou o jogador saiu
  get pending() { return !!job; },
  privacyForm() { if (native) AdMob.showPrivacyOptionsForm().catch(() => {}); },
};
