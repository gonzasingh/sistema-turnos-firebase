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

export const nombreOpcion = (o) => (o.para ? `${o.nombre} (${o.para})` : o.nombre);

// El servicio con el nombre, el precio y la duración de la opción elegida.
// null si falta elegirla, si ya no está o si el servicio no tiene opciones.
export function conOpcion(servicio, opcionId) {
  const opciones = opcionesDe(servicio);
  if (!opciones.length) return opcionId ? null : servicio;
  const o = opciones.find((x) => x.id === opcionId);
  return o ? { ...servicio, opcionId: o.id, nombre: `${servicio.nombre}: ${nombreOpcion(o)}`, precio: o.precio, duracion: o.duracion } : null;
}

// Todo lo que se puede reservar de un servicio: él mismo, o una entrada por opción.
export function variantes(servicio) {
  const opciones = opcionesDe(servicio);
  return opciones.length ? opciones.map((o) => conOpcion(servicio, o.id)) : [servicio];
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
