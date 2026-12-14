const BASE = {
  persona: 'Profesional',
  personas: 'Profesionales',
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
  barberia: { titulo: 'Barbería', persona: 'Barbero', personas: 'Barberos', icono: 'content_cut' },
  peluqueria: { titulo: 'Peluquería', persona: 'Estilista', personas: 'Estilistas', icono: 'content_cut' },
  unias: { titulo: 'Uñas', persona: 'Manicura', personas: 'Manicuras', icono: 'brush' },
  pestanias: { titulo: 'Pestañas y cejas', persona: 'Especialista', personas: 'Especialistas', icono: 'visibility' },
  estetica: { titulo: 'Estética', persona: 'Esteticista', personas: 'Esteticistas', icono: 'spa' },
  masajes: { titulo: 'Masajes y spa', persona: 'Masajista', personas: 'Masajistas', icono: 'self_improvement' },
  tatuajes: { titulo: 'Tatuajes', persona: 'Tatuador', personas: 'Tatuadores', icono: 'draw' },
  consultorio: { titulo: 'Consultorio', cliente: 'Paciente', clientes: 'Pacientes', icono: 'stethoscope' },
  odontologia: { titulo: 'Odontología', persona: 'Odontóloga', personas: 'Odontólogas', cliente: 'Paciente', clientes: 'Pacientes', icono: 'dentistry' },
  entrenamiento: { titulo: 'Entrenamiento', persona: 'Entrenador', personas: 'Entrenadores', cliente: 'Alumno', clientes: 'Alumnos', icono: 'fitness_center' },
  veterinaria: { titulo: 'Veterinaria', persona: 'Veterinario', personas: 'Veterinarios', icono: 'pets' },
  taller: { titulo: 'Taller mecánico', persona: 'Mecánico', personas: 'Mecánicos', icono: 'car_repair' },
  general: { titulo: 'Otro rubro' }
};

export function vocabulario(negocio) {
  return { ...BASE, ...(RUBROS[negocio?.rubro] ?? {}), ...(negocio?.vocabulario ?? {}) };
}
