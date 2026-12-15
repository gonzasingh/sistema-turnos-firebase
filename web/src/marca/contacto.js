// Datos de Sa-Turno para la página y los textos legales. Lo que quede vacío no se muestra.
export const CONTACTO = {
  whatsapp: '',
  email: ''
};

export const TITULAR = {
  nombre: '',
  cuit: '',
  domicilio: '',
  jurisdiccion: ''
};

export function linkContacto(texto = '') {
  if (!CONTACTO.whatsapp) return null;
  return `https://wa.me/${CONTACTO.whatsapp}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
