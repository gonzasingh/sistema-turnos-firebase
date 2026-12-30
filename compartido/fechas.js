export const DIAS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
export const NOMBRES_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function aMin(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
}

export function aHora(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const formatos = new Map();

function formatoDe(zona) {
  if (!formatos.has(zona)) {
    formatos.set(
      zona,
      new Intl.DateTimeFormat('en-US', {
        timeZone: zona,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    );
  }
  return formatos.get(zona);
}

function partes(zona, fecha) {
  return Object.fromEntries(formatoDe(zona).formatToParts(fecha).map((p) => [p.type, p.value]));
}

export function ahoraEn(zona, fecha = new Date()) {
  const p = partes(zona, fecha);
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

function desfase(zona, fecha) {
  const p = partes(zona, fecha);
  const comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((comoUtc - fecha.getTime()) / 60000);
}

export function instante(fecha, min, zona) {
  const [y, m, d] = fecha.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d, 0, min);
  let t = base - desfase(zona, new Date(base)) * 60000;
  const ajuste = desfase(zona, new Date(t));
  t = base - ajuste * 60000;
  return new Date(t);
}

export function sumarDias(fecha, n) {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function diaSemana(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function diasEntre(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function inicioSemana(fecha) {
  const dia = diaSemana(fecha);
  return sumarDias(fecha, dia === 0 ? -6 : 1 - dia);
}

export function fechaLarga(fecha) {
  const [, m, d] = fecha.split('-').map(Number);
  return `${NOMBRES_DIA[diaSemana(fecha)]} ${d} de ${NOMBRES_MES[m - 1]}`;
}

export function fechaCorta(fecha) {
  const [, m, d] = fecha.split('-').map(Number);
  return `${NOMBRES_DIA[diaSemana(fecha)].slice(0, 3)} ${d} ${NOMBRES_MES[m - 1].slice(0, 3)}`;
}

export function fechaRelativa(fecha, hoy) {
  const n = diasEntre(hoy, fecha);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  return fechaLarga(fecha);
}

export function duracionTexto(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
