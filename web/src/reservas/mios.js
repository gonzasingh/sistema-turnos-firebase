import { guardar, leerGuardado } from '../hooks.js';

const clave = (negocioId) => `turnos:mios:${negocioId}`;

// Los turnos sacados desde este dispositivo, para cambiarlos sin buscar el mensaje.
export const misTurnos = (negocioId, hoy) => (leerGuardado(clave(negocioId), null) ?? []).filter((t) => t.fecha >= hoy);

export function recordarTurno(negocioId, t) {
  const otros = (leerGuardado(clave(negocioId), null) ?? []).filter((x) => x.id !== t.id).slice(-5);
  // sinPagar: reservó y todavía espera que el negocio vea la transferencia. temporal: no pidió que lo recordemos, pero tiene que
  // poder volver después de pasar por la app del banco; se olvida al confirmarse.
  const { id, token, fecha, hora, servicioNombre, personaNombre, sinPagar, temporal } = t;
  guardar(clave(negocioId), [...otros, { id, token, fecha, hora, servicioNombre, personaNombre, ...(sinPagar ? { sinPagar, temporal } : {}) }].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora));
}

export function actualizarRecordado(negocioId, t) {
  const previo = (leerGuardado(clave(negocioId), null) ?? []).find((x) => x.id === t.id);
  if (previo?.temporal) olvidarTurno(negocioId, t.id);
  else if (previo) recordarTurno(negocioId, t);
}

export function olvidarTurno(negocioId, id) {
  const quedan = (leerGuardado(clave(negocioId), null) ?? []).filter((x) => x.id !== id);
  guardar(clave(negocioId), quedan.length ? quedan : null);
}
