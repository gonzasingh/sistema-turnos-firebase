const CONOCIDOS = {
  'auth/invalid-credential': 'El usuario o la clave no coinciden',
  'auth/invalid-login-credentials': 'El usuario o la clave no coinciden',
  'auth/operation-not-allowed': 'Falta activar el acceso con email y clave en Firebase',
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
  // El SDK de Firebase agrega el estado HTTP al final: "… [404]".
  const mensaje = e.message?.replace(/ \[\d{3}\]$/, '');
  if (e.code?.startsWith?.('functions/') && mensaje && mensaje !== 'INTERNAL') return mensaje;
  return mensaje && !/^[A-Z_]+$/.test(mensaje) ? mensaje : 'Algo falló. Probá de nuevo.';
}

export class ErrorDeDatos extends Error {
  constructor(mensaje, code = 'functions/failed-precondition') {
    super(mensaje);
    this.code = code;
  }
}
