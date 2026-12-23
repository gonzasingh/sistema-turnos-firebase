import { createContext, useContext, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

const oyentes = new Set();
const memoria = new Map();
const claro = window.matchMedia('(prefers-color-scheme: light)');

const leer = (clave) => {
  if (memoria.has(clave)) return memoria.get(clave);
  let valor = null;
  try {
    valor = localStorage.getItem(clave);
  } catch {
    valor = null;
  }
  memoria.set(clave, valor);
  return valor;
};

const suscribir = (aviso) => {
  oyentes.add(aviso);
  claro.addEventListener('change', aviso);
  return () => {
    oyentes.delete(aviso);
    claro.removeEventListener('change', aviso);
  };
};

export function guardarModo(clave, modo) {
  memoria.set(clave, modo);
  try {
    if (modo) localStorage.setItem(clave, modo);
    else localStorage.removeItem(clave);
  } catch {
    memoria.set(clave, modo);
  }
  oyentes.forEach((aviso) => aviso());
}

export function useModo(clave, porDefecto) {
  const guardado = useSyncExternalStore(suscribir, () => leer(clave));
  const delSistema = useSyncExternalStore(suscribir, () => (claro.matches ? 'claro' : 'oscuro'));
  const modo = guardado ?? porDefecto ?? delSistema;
  const alternar = () => {
    const cambiar = () => guardarModo(clave, modo === 'oscuro' ? 'claro' : 'oscuro');
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return cambiar();
    document.startViewTransition(() => flushSync(cambiar));
  };
  return [modo, alternar, guardado];
}

export const CLAVE_MARCA = 'saturno:modo';
export const claveDeNegocio = (id) => `turnos:modo:${id}`;

export const ModoNegocio = createContext({ modo: 'claro', elegido: null, alternar: () => {} });
export const useModoNegocio = () => useContext(ModoNegocio);
