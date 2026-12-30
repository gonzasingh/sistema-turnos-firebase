import { DIAS, aHora, aMin, ahoraEn, diaSemana, sumarDias } from './fechas.js';

export const PASO = 15;

export function bloques(inicio, duracion) {
  const lista = [];
  for (let m = inicio; m < inicio + duracion; m += PASO) lista.push(m);
  return lista;
}

// Un horario apartado para pagar la seña deja de contar cuando vence.
export const ocupadoVigente = (dato, ahora = Date.now()) => !(typeof dato?.vence === 'number' && dato.vence < ahora);

export function claveOcupado(personaId, fecha, min) {
  return `${personaId}_${fecha}_${aHora(min).replace(':', '')}`;
}

export function rangosDelDia(persona, fecha) {
  return persona.horario?.[DIAS[diaSemana(fecha)]] ?? [];
}

function seSuperponen(a1, a2, b1, b2) {
  return a1 < b2 && b1 < a2;
}

export function estaBloqueado(bloqueos, personaId, fecha, inicio, fin) {
  return bloqueos.some((b) => {
    if (b.personaId && b.personaId !== personaId) return false;
    if (fecha < b.desde || fecha > b.hasta) return false;
    if (!b.horaDesde || !b.horaHasta) return true;
    return seSuperponen(inicio, fin, aMin(b.horaDesde), aMin(b.horaHasta));
  });
}

export function atiendeEnHorario(persona, fecha, inicio, fin) {
  return rangosDelDia(persona, fecha).some((r) => inicio >= aMin(r.desde) && fin <= aMin(r.hasta));
}

export function personasPara(servicio, equipo) {
  return equipo.filter(
    (p) => p.activo !== false && (!p.servicios?.length || p.servicios.includes(servicio.id))
  );
}

export function primerMinutoReservable(fecha, negocio, ahora = new Date()) {
  const zona = negocio.zonaHoraria;
  const anticipacion = negocio.reservas?.anticipacionMin ?? 60;
  const hoy = ahoraEn(zona, ahora);
  const tope = hoy.min + anticipacion;
  const fechaTope = sumarDias(hoy.fecha, Math.floor(tope / 1440));
  if (fecha < fechaTope) return Infinity;
  if (fecha > fechaTope) return -1;
  return tope % 1440;
}

export function libresDelDia({ fecha, servicio, personas, bloqueos, ocupados, intervalo, desdeMin = -1, ignorar }) {
  const duracion = servicio.duracion;
  const porHora = new Map();
  for (const p of personas) {
    for (const r of rangosDelDia(p, fecha)) {
      const a = aMin(r.desde);
      const b = aMin(r.hasta);
      for (let t = a; t + duracion <= b; t += intervalo) {
        if (t < desdeMin) continue;
        if (estaBloqueado(bloqueos, p.id, fecha, t, t + duracion)) continue;
        const choca = bloques(t, duracion).some((m) => {
          const clave = claveOcupado(p.id, fecha, m);
          return ocupados.has(clave) && !(ignorar && ignorar.has(clave));
        });
        if (choca) continue;
        if (!porHora.has(t)) porHora.set(t, []);
        porHora.get(t).push(p.id);
      }
    }
  }
  return [...porHora.entries()].sort((x, y) => x[0] - y[0]).map(([min, ids]) => ({ min, personas: ids }));
}

export function elegirPersona(candidatos, cargaPorPersona) {
  return [...candidatos].sort((a, b) => (cargaPorPersona[a] ?? 0) - (cargaPorPersona[b] ?? 0))[0];
}

export function franja(min) {
  if (min < 12 * 60) return 'Mañana';
  if (min < 19 * 60) return 'Tarde';
  return 'Noche';
}

export function validarHorario(horario) {
  for (const dia of DIAS) {
    const rangos = horario?.[dia] ?? [];
    for (const r of rangos) {
      if (!/^\d{2}:\d{2}$/.test(r.desde) || !/^\d{2}:\d{2}$/.test(r.hasta)) return `Revisá el horario del ${dia}`;
      if (aMin(r.desde) >= aMin(r.hasta)) return `En ${dia}, la hora de cierre tiene que ser posterior a la de apertura`;
      if (aMin(r.desde) % PASO || aMin(r.hasta) % PASO) return `Usá horarios cada ${PASO} minutos`;
    }
    const orden = [...rangos].sort((x, y) => aMin(x.desde) - aMin(y.desde));
    for (let i = 1; i < orden.length; i++) {
      if (aMin(orden[i].desde) < aMin(orden[i - 1].hasta)) return `En ${dia} hay franjas que se pisan`;
    }
  }
  return null;
}
