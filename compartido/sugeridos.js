// Servicios para arrancar según el rubro. Sin precio: lo pone cada negocio.
const s = (nombre, duracion) => ({ nombre, duracion });

export const SUGERIDOS = {
  barberia: [s('Corte', 30), s('Corte y barba', 45), s('Barba', 30), s('Corte niño', 30), s('Color', 90)],
  peluqueria: [s('Corte', 45), s('Brushing', 45), s('Color', 120), s('Mechas o balayage', 180), s('Nutrición', 60), s('Peinado', 60)],
  unias: [s('Esmaltado semipermanente', 60), s('Kapping', 90), s('Esculpidas', 120), s('Manicuría', 45), s('Belleza de pies', 60), s('Retiro', 30)],
  pestanias: [s('Lifting de pestañas', 60), s('Extensiones pelo por pelo', 120), s('Service de extensiones', 60), s('Perfilado de cejas', 30), s('Laminado de cejas', 45)],
  estetica: [s('Limpieza facial', 60), s('Dermaplaning', 60), s('Depilación', 45), s('Maquillaje social', 60), s('Tratamiento corporal', 60)],
  masajes: [s('Masaje relajante', 60), s('Masaje descontracturante', 60), s('Drenaje linfático', 60), s('Piedras calientes', 75), s('Reflexología', 45)],
  tatuajes: [s('Consulta de diseño', 30), s('Tatuaje chico', 60), s('Tatuaje mediano', 180), s('Sesión larga', 300), s('Retoque', 60)],
  consultorio: [s('Primera consulta', 60), s('Consulta de seguimiento', 30), s('Control', 30), s('Consulta online', 45)],
  odontologia: [s('Consulta', 30), s('Limpieza', 45), s('Arreglo', 60), s('Extracción', 60), s('Control de ortodoncia', 30)],
  entrenamiento: [s('Clase personalizada', 60), s('Evaluación inicial', 45), s('Clase de prueba', 60), s('Plan y seguimiento', 30)],
  veterinaria: [s('Consulta', 30), s('Vacunación', 15), s('Baño', 60), s('Baño y corte', 90), s('Control', 30)],
  taller: [s('Diagnóstico', 60), s('Cambio de aceite y filtro', 60), s('Frenos', 120), s('Service completo', 180), s('Revisión para VTV', 60)],
  general: [s('Consulta', 30), s('Servicio', 60)]
};
