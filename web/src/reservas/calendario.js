import { aHora } from '../../../compartido/fechas.js';
import { instante } from '../../../compartido/fechas.js';

const sello = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function evento(negocio, turno, link) {
  const inicio = instante(turno.fecha, turno.hora, negocio.zonaHoraria);
  const fin = new Date(inicio.getTime() + turno.duracion * 60000);
  return {
    inicio,
    fin,
    titulo: `${turno.servicioNombre} · ${negocio.nombre}`,
    detalle: `Con ${turno.personaNombre} a las ${aHora(turno.hora)}.${link ? `\nCambiar o cancelar: ${link}` : ''}`,
    lugar: negocio.direccion ?? ''
  };
}

export function linkGoogle(negocio, turno, link) {
  const e = evento(negocio, turno, link);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.titulo,
    dates: `${sello(e.inicio)}/${sello(e.fin)}`,
    details: e.detalle,
    location: e.lugar
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

export function descargarIcs(negocio, turno, link) {
  const e = evento(negocio, turno, link);
  const escapar = (t) => t.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\;');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Turnos//ES',
    'BEGIN:VEVENT',
    `UID:${turno.id}@turnos`,
    `DTSTAMP:${sello(new Date())}`,
    `DTSTART:${sello(e.inicio)}`,
    `DTEND:${sello(e.fin)}`,
    `SUMMARY:${escapar(e.titulo)}`,
    `DESCRIPTION:${escapar(e.detalle)}`,
    `LOCATION:${escapar(e.lugar)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapar(e.titulo)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'turno.ics';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
