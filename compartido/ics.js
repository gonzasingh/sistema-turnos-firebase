// Archivos de calendario (.ics) que leen Google Calendar, Apple y Outlook.
export const sello = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

const escapar = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

// Las líneas no pueden pasar de 75 bytes; las largas siguen en la próxima con un espacio adelante.
function plegar(linea) {
  const partes = [];
  let actual = '';
  let bytes = 0;
  for (const letra of linea) {
    const largo = new TextEncoder().encode(letra).length;
    if (bytes + largo > (partes.length ? 74 : 75)) {
      partes.push(actual);
      actual = '';
      bytes = 0;
    }
    actual += letra;
    bytes += largo;
  }
  return [...partes, actual].join('\r\n ');
}

export function eventoIcs({ uid, inicio, fin, titulo, detalle, lugar, aviso, ahora = new Date() }) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${sello(ahora)}`,
    `DTSTART:${sello(inicio)}`,
    `DTEND:${sello(fin)}`,
    `SUMMARY:${escapar(titulo)}`,
    detalle && `DESCRIPTION:${escapar(detalle)}`,
    lugar && `LOCATION:${escapar(lugar)}`,
    ...(aviso ? ['BEGIN:VALARM', `TRIGGER:-PT${aviso}M`, 'ACTION:DISPLAY', `DESCRIPTION:${escapar(titulo)}`, 'END:VALARM'] : []),
    'END:VEVENT'
  ].filter(Boolean);
}

// Con nombre es un calendario para suscribirse; sin nombre, un turno suelto para descargar.
export function calendarioIcs({ nombre, eventos }) {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sa-Turno//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...(nombre ? [`X-WR-CALNAME:${escapar(nombre)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'] : []),
    ...eventos.flat(),
    'END:VCALENDAR'
  ].filter(Boolean);
  return `${lineas.map(plegar).join('\r\n')}\r\n`;
}
