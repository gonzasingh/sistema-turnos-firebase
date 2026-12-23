import { useSyncExternalStore } from 'react';

const oyentes = new Set();
let invitacion = null;

const avisar = () => oyentes.forEach((f) => f());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  invitacion = e;
  avisar();
});

window.addEventListener('appinstalled', () => {
  invitacion = null;
  avisar();
});

const suscribir = (f) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};

export const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const esApple = /iphone|ipad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function useInstalar() {
  const lista = useSyncExternalStore(suscribir, () => invitacion);
  if (!lista) return null;
  return async () => {
    await lista.prompt();
    await lista.userChoice;
    invitacion = null;
    avisar();
  };
}

function enlazar(rel, href) {
  let link = document.querySelector(`link[rel="${rel}"]`);
  if (!href) return link?.remove();
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    document.head.append(link);
  }
  if (link.getAttribute('href') !== href) link.href = href;
}

export function hacerInstalable(manifiesto, icono) {
  if (import.meta.env.VITE_DEMO) return;
  enlazar('manifest', manifiesto);
  enlazar('apple-touch-icon', icono);
}
