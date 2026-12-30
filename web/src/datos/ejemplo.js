import { ID_EJEMPLO } from '../ejemplo.js';
import { mechones } from './mechones.js';

const jornada = [{ desde: '09:00', hasta: '13:00' }, { desde: '15:00', hasta: '20:00' }];
const semana = { lun: jornada, mar: jornada, mie: jornada, jue: jornada, vie: jornada, sab: [{ desde: '09:00', hasta: '18:00' }], dom: [{ desde: '10:00', hasta: '15:00' }] };
const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none"><rect width="48" height="48" rx="16" fill="currentColor"/><path d="M33 12 18.5 31.5M15 12l14.5 19.5" stroke="var(--logo-fondo, #fff)" stroke-width="3" stroke-linecap="round"/><circle cx="15.5" cy="34" r="4" stroke="var(--logo-fondo, #fff)" stroke-width="3"/><circle cx="32.5" cy="34" r="4" stroke="var(--logo-fondo, #fff)" stroke-width="3"/></svg>';

export const ejemplo = {
  id: ID_EJEMPLO,
  nombre: 'Estudio Cometa',
  rubro: 'peluqueria',
  activo: true,
  logoSvg: logo,
  descripcion: 'Cortes, color y tratamientos en un espacio tranquilo. Atendemos con turno, así no esperás.',
  instagram: 'estudiocometa',
  colores: { marca: '#0F4BCA', tema: 'claro' },
  whatsapp: { via: 'web', numero: '5491100000000' },
  direccion: 'Calle de Ejemplo 123, Palermo',
  zonaHoraria: 'America/Argentina/Buenos_Aires',
  reservas: { anticipacionMin: 60, diasVista: 30, intervaloMin: 30, maxActivosPorCliente: 3, cambiosHastaMin: 240 },
  horario: semana,
  comisiones: { vera: 40, bruno: 40 },
  cobros: { conectado: true, modo: 'sena', tipo: 'porcentaje', valor: 30, devolver: true },
  historial: 60,
  portada: mechones({ ancho: 1400, alto: 560, fondo: '#0c1a48', raiz: '#14265e', puntas: '#d9694a', brillo: '#ffb692', onda: 190, hebras: 92, semilla: 21 }),
  inicial: {
    servicios: [
      { id: 'corte', foto: mechones({ fondo: '#dbe4f4', raiz: '#2e2420', puntas: '#5b4034', brillo: '#8d6a55', onda: 6, largo: 0.68, giro: 0, semilla: 3 }), nombre: 'Corte', categoria: 'Cortes', duracion: 45, precio: 18000, descripcion: 'Con lavado y secado' },
      { id: 'corte-barba', foto: mechones({ fondo: '#cbd6ea', raiz: '#1d1a19', puntas: '#4a3a33', brillo: '#7c6658', onda: 3, largo: 0.46, hebras: 46, giro: -14, semilla: 11 }), nombre: 'Corte y barba', categoria: 'Cortes', duracion: 60, precio: 24000, descripcion: 'Perfilado con navaja' },
      { id: 'corte-chicos', foto: mechones({ fondo: '#e6dfd0', raiz: '#8a5a2e', puntas: '#c48a4b', brillo: '#f0c88f', onda: 26, largo: 0.55, hebras: 30, giro: 10, semilla: 5 }), nombre: 'Corte para chicos', categoria: 'Cortes', duracion: 30, precio: 13000, descripcion: 'Hasta 12 años' },
      { id: 'color', foto: mechones({ fondo: '#4a1710', raiz: '#8e2b16', puntas: '#cf5a2c', brillo: '#f4a071', onda: 34, giro: 18, semilla: 9 }), nombre: 'Color completo', categoria: 'Color', duracion: 120, precio: 52000, descripcion: 'Raíz a puntas, con prueba de tono' },
      { id: 'balayage', foto: mechones({ fondo: '#2b211c', raiz: '#33251e', puntas: '#e3b878', brillo: '#f7e0b5', onda: 30, giro: -8, semilla: 13 }), nombre: 'Balayage', categoria: 'Color', duracion: 180, precio: 78000, descripcion: 'Incluye matiz y brushing' },
      { id: 'nutricion', foto: mechones({ fondo: '#17110f', raiz: '#1d1512', puntas: '#3b2820', brillo: '#a98f7f', onda: 14, hebras: 40, giro: 28, semilla: 17 }), nombre: 'Nutrición', categoria: 'Tratamientos', duracion: 60, precio: 26000, descripcion: 'Para cabello seco o procesado' }
    ],
    equipo: [
      { id: 'vera', nombre: 'Vera', servicios: [] },
      { id: 'bruno', nombre: 'Bruno', servicios: ['corte', 'corte-barba', 'corte-chicos'] },
      { id: 'abril', nombre: 'Abril', servicios: ['corte', 'color', 'balayage', 'nutricion'] }
    ],
    horario: semana
  }
};
