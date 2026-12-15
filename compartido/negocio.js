// Lo que comparten la web, la API y WhatsApp sobre la ficha de un negocio y sus accesos.
import { finDePrueba } from './planes.js';
import { RUBROS } from './vocabulario.js';

export const RUBROS_VALIDOS = Object.keys(RUBROS);

// El link del turnero es /<id>.
export const ID_VALIDO = /^(?=.{3,40}$)[a-z0-9]+(-[a-z0-9]+)*$/;
export const IDS_RESERVADOS = ['admin', 'api', 'assets', 'ejemplo', 'ingresar', 'panel', 'turno', 'sa-turno', 'privacidad', 'terminos', 'precios', 'planes', 'contacto', 'ayuda', 'blog'];
export const USUARIO_VALIDO = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const USUARIO_ADMIN = 'admin';
export const CLAVE_MINIMA = 8;

// Firebase Authentication pide un email: a quien entra con usuario le armamos uno que no existe.
export function correoDe(usuario) {
  const limpio = String(usuario ?? '').trim().toLowerCase();
  return limpio.includes('@') ? limpio : `${limpio}@turnos.local`;
}

export function idDesde(nombre) {
  return String(nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
}

const franja = [{ desde: '09:00', hasta: '18:00' }];
export const HORARIO_BASE = { lun: franja, mar: franja, mie: franja, jue: franja, vie: franja, sab: [], dom: [] };

export function nuevoNegocio({ id, nombre, rubro, plan = 'prueba', ahora = Date.now() }) {
  return {
    id,
    nombre,
    rubro,
    activo: true,
    plan,
    pruebaHasta: plan === 'prueba' ? finDePrueba(ahora) : null,
    colores: { marca: '#4F5B93', tema: 'claro' },
    whatsapp: { via: 'web', conectado: false, numero: '', phoneNumberId: '', idioma: 'es_AR' },
    direccion: '',
    zonaHoraria: 'America/Argentina/Buenos_Aires',
    reservas: { anticipacionMin: 60, diasVista: 30, intervaloMin: 30, maxActivosPorCliente: 3, cambiosHastaMin: 120 },
    horario: HORARIO_BASE
  };
}

export const MEDIOS_PAGO = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mercadopago: 'Mercado Pago',
  tarjeta: 'Tarjeta'
};
