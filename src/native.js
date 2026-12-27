// Recursos de celular: tela cheia e deitada, tela sempre ligada, botão voltar do Android.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

export const isNative = Capacitor.isNativePlatform();
export const isTouch = matchMedia('(pointer: coarse)').matches;

// No navegador do celular. Precisa ser chamado a partir de um toque.
export function goFullscreen() {
  if (isNative || !isTouch || document.fullscreenElement) return;
  try {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      ?.then(() => screen.orientation?.lock?.('landscape'))?.catch(() => {});
  } catch { /* o navegador não permite */ }
}

let lock = null;
export async function keepAwake(on) {
  try {
    if (!on) { await lock?.release(); lock = null; }
    else if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen');
  } catch { lock = null; }
}

// handler devolve false quando não há o que voltar: então o app fecha.
export function onBack(handler) {
  if (isNative) App.addListener('backButton', () => { if (!handler()) App.exitApp(); });
}
