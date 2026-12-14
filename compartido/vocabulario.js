const BASE = {
  persona: 'Profesional',
  personas: 'Profesionales',
  articulo: 'el',
  cualquiera: 'Cualquiera',
  cualquieraDetalle: 'Te asignamos quien tenga lugar',
  servicio: 'Servicio',
  servicios: 'Servicios',
  cliente: 'Cliente',
  clientes: 'Clientes',
  turno: 'turno',
  icono: 'event_available'
};

export const RUBROS = {
  taller: { persona: 'Mecánico', personas: 'Mecánicos', icono: 'car_repair' },
  barberia: { persona: 'Barbero', personas: 'Barberos', icono: 'content_cut' },
  peluqueria: { persona: 'Estilista', personas: 'Estilistas', articulo: 'le', icono: 'content_cut' },
  odontologia: { persona: 'Odontóloga', personas: 'Odontólogas', articulo: 'la', cliente: 'Paciente', clientes: 'Pacientes', icono: 'dentistry' },
  consultorio: { persona: 'Profesional', personas: 'Profesionales', cliente: 'Paciente', clientes: 'Pacientes', icono: 'stethoscope' },
  estetica: { persona: 'Esteticista', personas: 'Esteticistas', articulo: 'la', icono: 'spa' },
  veterinaria: { persona: 'Veterinario', personas: 'Veterinarios', icono: 'pets' },
  general: {}
};

export function vocabulario(negocio) {
  return { ...BASE, ...(RUBROS[negocio?.rubro] ?? {}), ...(negocio?.vocabulario ?? {}) };
}
