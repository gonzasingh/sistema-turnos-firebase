import { Icono } from '../ui/index.jsx';
import { plural } from '../formato.js';
import { estaBloqueado, rangosDelDia } from '../../../compartido/agenda.js';
import { aHora, aMin } from '../../../compartido/fechas.js';

const PISO = 0.95;
const ALTO_MINIMO = 27;

const horaCorta = (min) => (min % 60 ? aHora(min) : String(min / 60));

function rangoDelDia(equipo, fecha, turnos) {
  let a = Infinity;
  let b = -Infinity;
  equipo.forEach((p) =>
    rangosDelDia(p, fecha).forEach((r) => {
      a = Math.min(a, aMin(r.desde));
      b = Math.max(b, aMin(r.hasta));
    })
  );
  turnos.forEach((t) => {
    a = Math.min(a, t.hora);
    b = Math.max(b, t.hora + t.duracion);
  });
  if (a === Infinity) return [8 * 60, 20 * 60];
  return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
}

function cierres(rangos, inicio, fin) {
  const huecos = [];
  let desde = inicio;
  [...rangos]
    .map((r) => [aMin(r.desde), aMin(r.hasta)])
    .sort((a, b) => a[0] - b[0])
    .forEach(([a, b]) => {
      if (a > desde) huecos.push([desde, a]);
      desde = Math.max(desde, b);
    });
  if (desde < fin) huecos.push([desde, fin]);
  return huecos;
}

export default function LineaDeTiempo({ fecha, equipo, turnos, bloqueos, esperas, ahora, elegido, alAbrir, alCrear, intervalo }) {
  const [inicio, fin] = rangoDelDia(equipo, fecha, turnos);
  const horas = [];
  for (let m = inicio; m <= fin; m += 60) horas.push(m);
  const esHoy = fecha === ahora.fecha && ahora.min >= inicio && ahora.min <= fin;
  const piso = Math.max(PISO, ...turnos.map((t) => Math.min(1.8, ALTO_MINIMO / t.duracion)));
  const desde = (min) => `calc(${min - inicio} * var(--min))`;
  const largo = (min) => `calc(${min} * var(--min) - 4px)`;
  const huecos = equipo.map((p) => cierres(rangosDelDia(p, fecha), inicio, fin));
  const cerradoParaTodos = ([a, b]) => huecos.every((h) => h.some(([x, y]) => x <= a && y >= b));

  const crear = (e, p, rangos) => {
    if (e.target !== e.currentTarget) return;
    const caja = e.currentTarget.getBoundingClientRect();
    const min = inicio + Math.floor((((e.clientY - caja.top) / caja.height) * (fin - inicio)) / intervalo) * intervalo;
    const atiende = rangos.some((r) => min >= aMin(r.desde) && min < aMin(r.hasta));
    if (atiende && !estaBloqueado(bloqueos, p.id, fecha, min, min + intervalo)) alCrear({ personaId: p.id, fecha, hora: min });
  };

  return (
    <div className="linea" style={{ '--columnas': equipo.length, '--total': fin - inicio, '--piso': `${piso}px` }}>
      <div className="linea-horas numeros" aria-hidden="true">
        {horas.map((m) => (
          <span key={m} style={{ top: desde(m) }}>
            {m / 60}
          </span>
        ))}
      </div>
      {equipo.map((p, i) => {
        const suyos = turnos.filter((t) => t.personaId === p.id);
        const cuantos = suyos.filter((t) => t.estado !== 'cancelado').length;
        const susBloqueos = bloqueos.filter((b) => (!b.personaId || b.personaId === p.id) && fecha >= b.desde && fecha <= b.hasta);
        return (
          <section key={p.id} className="linea-persona" aria-label={p.nombre}>
            <h2>
              <span>{p.nombre}</span> <span className="numeros apagado">{plural(cuantos, 'turno', 'turnos')}</span>
            </h2>
            <div className="linea-columna" onClick={(e) => crear(e, p, rangosDelDia(p, fecha))}>
              {huecos[i].map(([a, b]) => (
                <span key={a} className="linea-cierre" style={{ top: desde(a), height: largo(b - a) }}>
                  {b - a >= 45 && (a === inicio && b === fin ? 'No atiende' : `${cerradoParaTodos([a, b]) ? 'Cerrado' : 'No atiende'} de ${horaCorta(a)} a ${horaCorta(b)}`)}
                </span>
              ))}
              {susBloqueos.map((b) => {
                const a = Math.max(b.horaDesde ? aMin(b.horaDesde) : inicio, inicio);
                const z = Math.min(b.horaHasta ? aMin(b.horaHasta) : fin, fin);
                if (z <= a) return null;
                return (
                  <span key={b.id} className="linea-cierre linea-bloqueo" style={{ top: desde(a), height: largo(z - a) }}>
                    <Icono n="block" tam={16} /> {b.motivo || 'Bloqueado'}
                  </span>
                );
              })}
              {esperas
                .filter((t) => t.personaId === p.id)
                .map((t) => (
                  <span key={t.id} className="linea-cierre linea-espera" style={{ top: desde(t.hora), height: largo(t.duracion) }} title={`${t.cliente.nombre}, ${t.servicioNombre}: falta confirmar la transferencia`}>
                    <Icono n="hourglass_top" tam={16} /> <span>{t.cliente.nombre}, falta la transferencia</span>
                  </span>
                ))}
              {suyos.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`bloque turno-${t.estado} ${!t.visto && t.estado !== 'cancelado' ? 'es-nuevo' : ''}`}
                  data-corto={t.duracion * piso < 50 || undefined}
                  aria-pressed={t.id === elegido}
                  aria-label={`${t.cliente.nombre}, ${t.servicioNombre}, de ${aHora(t.hora)} a ${aHora(t.hora + t.duracion)}`}
                  style={{ top: desde(t.hora), height: largo(t.duracion) }}
                  onClick={() => alAbrir(t)}
                >
                  <b>{t.cliente.nombre}</b>
                  <span>{t.servicioNombre}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {esHoy && (
        <div className="linea-ahora" style={{ '--ahora': ahora.min - inicio }}>
          <b className="numeros">{aHora(ahora.min)}</b>
        </div>
      )}
    </div>
  );
}
