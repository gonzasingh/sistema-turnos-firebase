import { guardar, leerGuardado } from '../hooks.js';

const clave = (negocioId) => `turnos:mios:${negocioId}`;

// Los turnos sacados desde este dispositivo, para cambiarlos sin buscar el mensaje.
export const misTurnos = (negocioId, hoy) => (leerGuardado(clave(negocioId), null) ?? []).filter((t) => t.fecha >= hoy);

export function recordarTurno(negocioId, t) {
  const otros = (leerGuardado(clave(negocioId), null) ?? []).filter((x) => x.id !== t.id).slice(-5);
  const { id, token, fecha, hora, servicioNombre, personaNombre } = t;
  guardar(clave(negocioId), [...otros, { id, token, fecha, hora, servicioNombre, personaNombre }].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hora - b.hora));
}

export function actualizarRecordado(negocioId, t) {
  if ((leerGuardado(clave(negocioId), null) ?? []).some((x) => x.id === t.id)) recordarTurno(negocioId, t);
}

export function olvidarTurno(negocioId, id) {
  const quedan = (leerGuardado(clave(negocioId), null) ?? []).filter((x) => x.id !== id);
  guardar(clave(negocioId), quedan.length ? quedan : null);
}
