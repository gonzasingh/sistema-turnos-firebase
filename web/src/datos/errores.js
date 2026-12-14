const CONOCIDOS = {
  'auth/invalid-credential': 'El email o la clave no coinciden',
  'auth/invalid-email': 'Ese email no es válido',
  'auth/too-many-requests': 'Demasiados intentos. Esperá unos minutos.',
  'auth/network-request-failed': 'Sin conexión. Revisá internet y probá de nuevo.',
  'permission-denied': 'No tenés permiso para hacer eso',
  unavailable: 'Sin conexión. Revisá internet y probá de nuevo.',
  'functions/unavailable': 'Sin conexión. Revisá internet y probá de nuevo.',
  'functions/internal': 'Algo falló de nuestro lado. Probá de nuevo en un rato.'
};

export function mensajeDeError(e) {
  if (!e) return 'Algo falló. Probá de nuevo.';
  if (CONOCIDOS[e.code]) return CONOCIDOS[e.code];
  if (e.code?.startsWith?.('functions/') && e.message && e.message !== 'INTERNAL') return e.message;
  return e.message && !/^[A-Z_]+$/.test(e.message) ? e.message : 'Algo falló. Probá de nuevo.';
}

export class ErrorDeDatos extends Error {
  constructor(mensaje, code = 'functions/failed-precondition') {
    super(mensaje);
    this.code = code;
  }
}
