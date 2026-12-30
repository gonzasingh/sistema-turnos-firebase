// Qué trae cada plan. Lo que un plan no trae no se ofrece en el panel ni sale por WhatsApp.
export const DIAS_PRUEBA = 30;

// null es sin tope. clientes es la ficha completa: notas y filtros.
export const PLANES = {
  basico: {
    nombre: 'Básico',
    precio: 16000,
    turnosMes: 100,
    servicios: 5,
    equipo: 3,
    caja: false,
    clientes: false,
    recordatorios: false,
    chat: false,
    agente: false,
    cobros: false,
    comisiones: false,
    reportes: false
  },
  pro: {
    nombre: 'Pro',
    precio: 30000,
    turnosMes: null,
    servicios: null,
    equipo: null,
    caja: true,
    clientes: true,
    recordatorios: true,
    chat: true,
    agente: true,
    cobros: true,
    comisiones: true,
    reportes: true
  }
};

export const PLANES_VALIDOS = ['prueba', 'basico', 'pro'];

const DIA = 86400000;

export function enMs(valor) {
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

export function topeServicios(negocio) {
  return planDe(negocio).servicios;
}

export function topeTurnosMes(negocio) {
  return planDe(negocio).turnosMes;
}

export const porOrden = (a, b) => (a.orden ?? 99) - (b.orden ?? 99) || String(a.nombre).localeCompare(String(b.nombre));

// Los que se pueden reservar: los activos, en el orden del panel, hasta el tope del plan.
export function serviciosEnPlan(negocio, servicios) {
  const activos = servicios.filter((s) => s.activo !== false).sort(porOrden);
  const tope = topeServicios(negocio);
  return tope === null ? activos : activos.slice(0, tope);
}

export function mesDe(fecha) {
  const [a, m] = fecha.split('-').map(Number);
  const siguiente = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return { desde: `${fecha.slice(0, 7)}-01`, hasta: `${siguiente}-01` };
}

export function precioTexto(precio) {
  return `$${precio.toLocaleString('es-AR')}`;
}
