import { useLayoutEffect } from 'react';
import { hacerInstalable } from '../instalar.js';
import { CLAVE_MARCA, useModo } from '../modo.js';
import { neutrosDe, pintar } from '../neutros.js';

const COLORES = {
  claro: {
    '--primary': '#0f4bca',
    '--on-primary': '#ffffff',
    '--primary-container': '#dfeafd',
    '--on-primary-container': '#123f97',
    '--inverse-primary': '#ffb38a',
    '--secondary': '#3d6fd8',
    '--on-secondary': '#ffffff',
    '--secondary-container': '#dfeafd',
    '--on-secondary-container': '#123f97',
    '--tertiary': '#c04a16',
    '--on-tertiary': '#ffffff',
    '--tertiary-container': '#ffe4d5',
    '--on-tertiary-container': '#7a2c0c',
    '--error': '#c2320f',
    '--on-error': '#ffffff',
    '--error-container': '#fde2da',
    '--on-error-container': '#7f1d06',
    '--acento': '#121316',
    '--sobre-acento': '#ffffff',
    '--c1': '#0f4bca',
    '--c2': '#2f72ea',
    '--c3': '#ff9676',
    '--c4': '#ffcb9f'
  },
  oscuro: {
    '--primary': '#a9c4ff',
    '--on-primary': '#0a1f4d',
    '--primary-container': '#1c2b50',
    '--on-primary-container': '#c5d7ff',
    '--inverse-primary': '#0f4bca',
    '--secondary': '#8fb0fa',
    '--on-secondary': '#0a1f4d',
    '--secondary-container': '#1c2b50',
    '--on-secondary-container': '#c5d7ff',
    '--tertiary': '#ffb38a',
    '--on-tertiary': '#431502',
    '--tertiary-container': '#4a2212',
    '--on-tertiary-container': '#ffdcc9',
    '--error': '#ff9a7a',
    '--on-error': '#4a1002',
    '--error-container': '#5a1c0c',
    '--on-error-container': '#ffdacf',
    '--acento': '#f5f5f7',
    '--sobre-acento': '#121316',
    '--c1': '#0a1024',
    '--c2': '#16275c',
    '--c3': '#c8452c',
    '--c4': '#ffa16f'
  }
};

export function useMarca(titulo) {
  const [modo, alternar] = useModo(CLAVE_MARCA);
  useLayoutEffect(() => {
    pintar({ ...neutrosDe(modo), ...COLORES[modo], '--marca': '#f58634', '--coral': '#f58634', '--sobre-coral': '#240c03' }, modo);
  }, [modo]);
  useLayoutEffect(() => {
    const icono = document.querySelector('link[rel="icon"]');
    if (icono) icono.href = '/favicon.svg';
    document.title = titulo;
    hacerInstalable('/manifiesto.json', '/apple-touch-icon.png');
  }, [titulo]);
  return [modo, alternar];
}
