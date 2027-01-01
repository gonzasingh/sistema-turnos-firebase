// Las opciones de un servicio: zonas del cuerpo, tamaños o lo que lo divida, cada una con su precio y su duración.
// Van en el mismo documento del servicio, en opciones: [{ id, nombre, para, precio, duracion }]. Sin "para" es para todos.
export const PUBLICOS = { mujeres: 'Mujeres', hombres: 'Hombres' };
export const MAX_OPCIONES = 60;

const entre = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

// Las reglas de Firestore no miran adentro de una lista: lo que venga mal se corrige acá.
export function opcionesDe(servicio) {
  if (!Array.isArray(servicio?.opciones)) return [];
  return servicio.opciones
    .filter((o) => o?.id && o.nombre)
    .slice(0, MAX_OPCIONES)
    .map((o) => ({
      id: String(o.id),
      nombre: String(o.nombre).slice(0, 60),
      para: Object.hasOwn(PUBLICOS, String(o.para)) ? o.para : '',
      precio: entre(o.precio, 0, 1e9) ? o.precio : null,
      duracion: entre(o.duracion, 15, 480) ? o.duracion : servicio.duracion
    }));
}

// 'Axilas, Bozo (mujeres)'. Entre las elegidas nunca hay de mujeres y de hombres a la vez.
export function nombreOpciones(elegidas) {
  const para = elegidas.find((o) => o.para)?.para;
  return `${elegidas.map((o) => o.nombre).join(', ')}${para ? ` (${para})` : ''}`;
}

// Se elige más de una salvo que el negocio lo apague: sirve para zonas, no para "30 o 60 minutos".
export const admiteVarias = (servicio) => servicio?.variasOpciones !== false;

const seMezclan = (a, b) => Boolean(a.para && b.para && a.para !== b.para);

// El servicio con lo elegido: el nombre lo dice, y el precio y la duración son la suma. ids: uno o una lista.
// Si a una le falta el precio, el total queda sin precio: es mejor que mostrar uno incompleto.
// null si falta elegir, si alguna ya no está, si no admite varias, si mezcla mujeres y hombres o si el servicio no tiene opciones.
export function conOpciones(servicio, ids) {
  const opciones = opcionesDe(servicio);
  const pedidas = new Set([ids ?? []].flat().filter(Boolean).map(String));
  if (!opciones.length) return pedidas.size ? null : servicio;
  const elegidas = opciones.filter((o) => pedidas.has(o.id));
  if (!elegidas.length || elegidas.length !== pedidas.size) return null;
  if (elegidas.length > 1 && (!admiteVarias(servicio) || elegidas.some((a) => elegidas.some((b) => seMezclan(a, b))))) return null;
  return {
    ...servicio,
    // Va tal cual en el turno: con esto los reportes cuentan cada opción por separado.
    elegidas: elegidas.map((o) => ({ id: o.id, nombre: `${servicio.nombre}: ${nombreOpciones([o])}`, precio: o.precio })),
    nombre: `${servicio.nombre}: ${nombreOpciones(elegidas)}`,
    precio: elegidas.some((o) => o.precio === null) ? null : elegidas.reduce((total, o) => total + o.precio, 0),
    duracion: elegidas.reduce((total, o) => total + o.duracion, 0)
  };
}

// Cómo queda lo elegido al tocar una. Una de mujeres saca las de hombres, y al revés.
export function alternarOpcion(servicio, ids, id) {
  if (!admiteVarias(servicio)) return [id];
  const opciones = opcionesDe(servicio);
  const tocada = opciones.find((o) => o.id === id);
  const siguen = opciones.filter((o) => o !== tocada && ids.includes(o.id) && !seMezclan(o, tocada)).map((o) => o.id);
  return ids.includes(id) ? siguen : [...siguen, id];
}

// Todo lo que se puede reservar de un servicio: él mismo, o una entrada por opción.
export function variantes(servicio) {
  const opciones = opcionesDe(servicio);
  return opciones.length ? opciones.map((o) => conOpciones(servicio, o.id)) : [servicio];
}

// Para quién hay opciones. Vacío si ninguna distingue.
export function publicosDe(opciones) {
  if (opciones.every((o) => !o.para)) return [];
  return Object.keys(PUBLICOS).filter((p) => opciones.some((o) => !o.para || o.para === p));
}

export const opcionesPara = (opciones, publico) => (publico ? opciones.filter((o) => !o.para || o.para === publico) : opciones);

// El más barato, para mostrar "desde".
export function precioDesde(opciones) {
  const precios = opciones.map((o) => o.precio).filter((p) => p > 0);
  return precios.length ? Math.min(...precios) : null;
}
