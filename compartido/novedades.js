import { pagado } from './cobros.js';
import { aHora, fechaCorta } from './fechas.js';
import { precioTexto } from './planes.js';

export const AJUSTES = { nuevos: true, cambios: true, cancelaciones: true };
export const AJUSTE_DE = { nuevo: 'nuevos', transferencia: 'nuevos', cambio: 'cambios', cancelacion: 'cancelaciones' };

export function tipoDeNovedad(turno) {
  if (turno.estado === 'cancelado') return turno.canceladoPor === 'cliente' ? 'cancelacion' : null;
  if (turno.modificadoPor === 'cliente' && turno.historial?.length) return 'cambio';
  return turno.origen === 'panel' ? null : 'nuevo';
}

const cuando = (t) => `${fechaCorta(t.fecha)} a las ${aHora(t.hora)}`;

export function textoDeNovedad(tipo, turno, antes = turno.historial?.at(-1)) {
  const nombre = turno.cliente.nombre;
  const que = `${turno.servicioNombre} con ${turno.personaNombre}`;
  // Reservó y espera que el negocio vea la plata: turno trae además monto y avisado.
  if (tipo === 'transferencia') {
    return {
      titulo: turno.avisado ? `${nombre} avisó que transfirió ${precioTexto(turno.monto)}` : `${nombre} reservó y tiene que transferir ${precioTexto(turno.monto)}`,
      detalle: `${que}, ${cuando(turno)}. Confirmalo cuando veas la plata en tu cuenta`
    };
  }
  if (tipo === 'cancelacion') {
    const cobro = pagado(turno) ? `. Ya había pagado ${precioTexto(pagado(turno))}` : '';
    return { titulo: `${nombre} canceló su turno`, detalle: `${que}, ${cuando(turno)}${cobro}${turno.motivo ? `. Motivo: ${turno.motivo}` : ''}` };
  }
  if (tipo === 'cambio') {
    const previo = antes ? `. Antes era ${antes.fecha === turno.fecha ? `a las ${aHora(antes.hora)}` : `el ${cuando(antes)}`}` : '';
    return { titulo: `${nombre} cambió su turno`, detalle: `${que}, ahora ${cuando(turno)}${previo}` };
  }
  return { titulo: `${nombre} reservó un turno`, detalle: `${que}, ${cuando(turno)}` };
}

export const rutaDeNovedad = (negocioId, turnoId, fecha, cancelado = false) => `/${negocioId}/panel/agenda?fecha=${fecha}&turno=${turnoId}${cancelado ? '&cancelado=1' : ''}`;
