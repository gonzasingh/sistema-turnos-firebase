// Qué trae cada plan. Lo que un plan no trae no se ofrece en el panel ni sale por WhatsApp.
export const DIAS_PRUEBA = 30;

export const PLANES = {
  basico: { nombre: 'Básico', precio: 16000, equipo: 3, recordatorios: false, chat: false, comisiones: false, reportes: false },
  pro: { nombre: 'Pro', precio: 30000, equipo: null, recordatorios: true, chat: true, comisiones: true, reportes: true }
};

export const PLANES_VALIDOS = ['prueba', 'basico', 'pro'];

const DIA = 86400000;

function enMs(valor) {
  if (valor == null) return null;
  if (typeof valor === 'number') return valor;
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (typeof valor.seconds === 'number') return valor.seconds * 1000;
  return null;
}

export function finDePrueba(desde = Date.now()) {
  return new Date(desde + DIAS_PRUEBA * DIA);
}

// Un turnero sin plan es de antes de que hubiera planes: sigue con todo.
// La prueba trae lo del Pro; al vencer no se corta nada hasta que el administrador elige el plan.
export function planDe(negocio, ahora = Date.now()) {
  const id = PLANES_VALIDOS.includes(negocio?.plan) ? negocio.plan : 'pro';
  if (id !== 'prueba') return { id, ...PLANES[id], prueba: false };
  const vence = enMs(negocio.pruebaHasta);
  const dias = vence === null ? null : Math.ceil((vence - ahora) / DIA);
  return { id, ...PLANES.pro, nombre: 'Prueba', prueba: true, vence, dias, vencida: dias !== null && dias <= 0 };
}

export function permite(negocio, funcion) {
  return Boolean(planDe(negocio)[funcion]);
}

export function topeEquipo(negocio) {
  return planDe(negocio).equipo;
}

export function precioTexto(precio) {
  return `$${precio.toLocaleString('es-AR')}`;
}
