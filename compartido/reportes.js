import { estaBloqueado, rangosDelDia } from './agenda.js';
import { cobrosEntre, falta, pagado } from './cobros.js';
import { aMin, diasEntre, sumarDias } from './fechas.js';
import { MEDIOS_PAGO } from './negocio.js';

const sumar = (lista, valor) => lista.reduce((total, x) => total + valor(x), 0);
// Lo que de verdad llegó. Los movimientos cargados a mano no tienen neto.
const entro = (e) => e.neto ?? e.monto;

// Lo que gastó el cliente: lo cobrado, o el precio si se atendió y nadie cargó el cobro.
export function ingresoDe(t) {
  return pagado(t) + (t.estado === 'completado' ? falta(t) : 0);
}

// Lo que entró esos días más lo que falta cobrar de los turnos de esos días.
export function ingresosEsperados(turnos, desde, hasta, zona) {
  const del = turnos.filter((t) => t.fecha >= desde && t.fecha <= hasta);
  return sumar(cobrosEntre(turnos, desde, hasta, zona), entro) + sumar(del, falta);
}

export function minutosAbiertos(equipo, bloqueos, desde, hasta) {
  let total = 0;
  const activos = equipo.filter((p) => p.activo !== false);
  for (let i = 0; i <= diasEntre(desde, hasta); i++) {
    const fecha = sumarDias(desde, i);
    for (const p of activos) {
      for (const r of rangosDelDia(p, fecha)) {
        for (let m = aMin(r.desde); m < aMin(r.hasta); m += 15) if (!estaBloqueado(bloqueos, p.id, fecha, m, m + 15)) total += 15;
      }
    }
  }
  return total;
}

export function ocupacion(turnos, equipo, bloqueos, desde, hasta) {
  const abiertos = minutosAbiertos(equipo, bloqueos, desde, hasta);
  const tomados = sumar(turnos.filter((t) => t.estado !== 'cancelado' && t.fecha >= desde && t.fecha <= hasta), (t) => t.duracion);
  return abiertos ? Math.min(1, tomados / abiertos) : 0;
}

// Un turno con varias opciones cuenta en cada una, y lo que entró se reparte según el precio de cada una.
function serviciosDe(t) {
  if (!t.opciones?.length) return [{ id: t.opcionId ? `${t.servicioId}/${t.opcionId}` : t.servicioId, nombre: t.servicioNombre, parte: 1 }];
  const total = sumar(t.opciones, (o) => o.precio ?? 0);
  const pareja = !total || t.opciones.some((o) => o.precio == null);
  return t.opciones.map((o) => ({ id: `${t.servicioId}/${o.id}`, nombre: o.nombre, parte: pareja ? 1 / t.opciones.length : o.precio / total }));
}

const personaDe = (t) => [{ id: t.personaId, nombre: t.personaNombre, parte: 1 }];

function ranking(turnos, entradas, partesDe) {
  const grupos = new Map();
  for (const t of turnos) {
    for (const { id, nombre } of partesDe(t)) {
      const g = grupos.get(id) ?? { id, nombre, turnos: 0, ingresos: 0 };
      g.turnos += 1;
      grupos.set(id, g);
    }
  }
  for (const e of entradas) {
    for (const { id, parte } of partesDe(e.turno)) {
      const g = grupos.get(id);
      if (g) g.ingresos += entro(e) * parte;
    }
  }
  return [...grupos.values()].sort((a, b) => b.turnos - a.turnos || b.ingresos - a.ingresos);
}

// turnos incluye los que vienen después de hasta: pueden tener una seña o un pago de estos días.
export function reporte(turnos, { equipo, bloqueos, desde, hasta, zona }) {
  const del = turnos.filter((t) => t.fecha >= desde && t.fecha <= hasta);
  const vigentes = del.filter((t) => t.estado !== 'cancelado');
  const entradas = [
    ...cobrosEntre(turnos, desde, hasta, zona),
    ...vigentes.filter((t) => t.estado === 'completado' && falta(t)).map((t) => ({ turno: t, fecha: t.fecha, monto: falta(t) }))
  ];
  const dias = Array.from({ length: diasEntre(desde, hasta) + 1 }, (_, i) => {
    const fecha = sumarDias(desde, i);
    const suyos = vigentes.filter((t) => t.fecha === fecha);
    return { fecha, turnos: suyos.length, ingresos: sumar(entradas.filter((e) => e.fecha === fecha), entro) };
  });
  const horas = new Map();
  vigentes.forEach((t) => horas.set(Math.floor(t.hora / 60), (horas.get(Math.floor(t.hora / 60)) ?? 0) + 1));
  const terminados = vigentes.filter((t) => t.estado !== 'confirmado');
  return {
    dias,
    turnos: vigentes.length,
    ingresos: sumar(entradas, entro),
    ocupacion: ocupacion(del, equipo, bloqueos, desde, hasta),
    cancelados: del.length - vigentes.length,
    ausentes: terminados.filter((t) => t.estado === 'ausente').length,
    terminados: terminados.length,
    servicios: ranking(vigentes, entradas, serviciosDe),
    personas: ranking(vigentes, entradas, personaDe),
    horas: [...horas].sort((a, b) => a[0] - b[0]).map(([hora, cantidad]) => ({ hora, cantidad }))
  };
}

// La comisión va con el turno atendido, no con el día en que se pagó.
export function caja({ turnos, cobros, movimientos, comisiones = {} }) {
  const gastos = movimientos.filter((m) => m.tipo === 'gasto');
  const otros = movimientos.filter((m) => m.tipo === 'ingreso');
  const entradas = [...cobros, ...otros];
  const personas = new Map();
  for (const t of turnos.filter((x) => x.estado === 'completado' && pagado(x))) {
    const p = personas.get(t.personaId) ?? { id: t.personaId, nombre: t.personaNombre, cobrado: 0 };
    p.cobrado += pagado(t);
    personas.set(t.personaId, p);
  }
  const ingresos = sumar(entradas, entro);
  const egresos = sumar(gastos, (g) => g.monto);
  return {
    ingresos,
    egresos,
    saldo: ingresos - egresos,
    medios: Object.entries(MEDIOS_PAGO)
      .map(([id, nombre]) => ({
        id,
        nombre,
        ingresos: sumar(entradas.filter((e) => e.medio === id), entro),
        egresos: sumar(gastos.filter((g) => g.medio === id), (g) => g.monto)
      }))
      .filter((m) => m.ingresos || m.egresos),
    personas: [...personas.values()]
      .map((p) => ({ ...p, porcentaje: comisiones[p.id] ?? 0, comision: Math.round((p.cobrado * (comisiones[p.id] ?? 0)) / 100) }))
      .sort((a, b) => b.cobrado - a.cobrado)
  };
}

// Días desde la última visita. Negativo si ya tiene un turno por delante.
export function diasSinVenir(cliente, hoy) {
  return cliente.ultimoTurno ? diasEntre(cliente.ultimoTurno, hoy) : null;
}
