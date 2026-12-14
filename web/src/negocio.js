import { vocabulario } from '../../compartido/vocabulario.js';

const COLORES = { marca: '#4F5B93', tema: 'claro' };

// La ficha que llega de la base, con lo que necesitan las pantallas.
export function componerNegocio(ficha) {
  return { ...ficha, colores: { ...COLORES, ...ficha.colores }, voc: vocabulario(ficha) };
}
