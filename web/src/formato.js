import { abreAppDeMapas, mapaPara } from '../../compartido/mensajes.js';
import { precioDesde } from '../../compartido/opciones.js';

const moneda = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const corto = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });

export const pesos = (n) => moneda.format(n ?? 0);
export const pesosCorto = (n) => (Math.abs(n) >= 100000 ? `$ ${corto.format(n)}` : moneda.format(n ?? 0));
export const porciento = (n) => `${Math.round(n * 100)}%`;
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function resumenDeOpciones(opciones) {
  const desde = precioDesde(opciones);
  return [plural(opciones.length, 'opción', 'opciones'), desde && `desde ${pesos(desde)}`].filter(Boolean).join(' · ');
}

// El link "Cómo llegar": en Android abre la app de Google Maps con la dirección; en lo demás, una pestaña nueva.
export function linkAlMapa(direccion) {
  const agente = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const href = mapaPara(direccion, agente);
  return abreAppDeMapas(agente) ? { href } : { href, target: '_blank', rel: 'noreferrer' };
}
