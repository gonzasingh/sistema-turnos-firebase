import { useEffect, useMemo, useRef, useState } from 'react';
import { datos } from '../datos/index.js';
import { useAhora } from '../hooks.js';
import { Icono, Vacio } from '../ui/index.jsx';
import { bloques, claveOcupado, franja, libresDelDia, personasPara, primerMinutoReservable } from '../../../compartido/agenda.js';
import { NOMBRES_DIA, NOMBRES_MES, aHora, diaSemana, fechaLarga, sumarDias } from '../../../compartido/fechas.js';

export default function SelectorHorario({ negocio, catalogo, servicio, personaId, valor, alElegir, staff = false, ignorarTurno = null }) {
  const ahora = useAhora(negocio.zonaHoraria);
  const dias = staff ? 60 : negocio.reservas?.diasVista ?? 30;
  const intervalo = negocio.reservas?.intervaloMin ?? 30;
  const desde = ahora.fecha;
  const hasta = sumarDias(desde, dias);
  const [ocupados, setOcupados] = useState(null);
  const tira = useRef(null);
  const elegidoAntes = useRef(valor);

  useEffect(() => datos.escucharOcupados(negocio.id, desde, hasta, setOcupados), [negocio.id, desde, hasta]);

  const personas = useMemo(() => {
    const todas = personasPara(servicio, catalogo.equipo);
    return personaId && personaId !== 'cualquiera' ? todas.filter((p) => p.id === personaId) : todas;
  }, [servicio, catalogo.equipo, personaId]);

  const ignorar = useMemo(
    () =>
      ignorarTurno
        ? new Set(bloques(ignorarTurno.hora, ignorarTurno.duracion).map((m) => claveOcupado(ignorarTurno.personaId, ignorarTurno.fecha, m)))
        : null,
    [ignorarTurno]
  );

  const calendario = useMemo(() => {
    if (!ocupados) return null;
    return Array.from({ length: dias + 1 }, (_, i) => {
      const fecha = sumarDias(desde, i);
      const desdeMin = staff ? (fecha === ahora.fecha ? ahora.min : -1) : primerMinutoReservable(fecha, negocio);
      const libres =
        desdeMin === Infinity
          ? []
          : libresDelDia({ fecha, servicio, personas, bloqueos: catalogo.bloqueos, ocupados, intervalo, desdeMin, ignorar });
      return { fecha, libres };
    });
  }, [ocupados, dias, desde, staff, ahora, negocio, servicio, personas, catalogo.bloqueos, intervalo, ignorar]);

  const fechaVista = valor?.fecha ?? calendario?.find((d) => d.libres.length)?.fecha ?? null;
  const delDia = calendario?.find((d) => d.fecha === fechaVista)?.libres ?? [];

  const ajustado = useRef(false);

  useEffect(() => {
    if (!calendario) return;
    if (!valor?.fecha) {
      if (fechaVista) alElegir({ fecha: fechaVista, hora: null });
      ajustado.current = true;
      return;
    }
    if (ajustado.current) return;
    ajustado.current = true;
    const pedido = calendario.find((d) => d.fecha === valor.fecha);
    if (!pedido?.libres.length) {
      const siguiente = calendario.find((d) => d.fecha >= valor.fecha && d.libres.length);
      if (siguiente) alElegir({ fecha: siguiente.fecha, hora: null });
    }
  }, [calendario, fechaVista, valor?.fecha, alElegir]);

  useEffect(() => {
    if (!calendario || valor?.hora == null) return;
    const sigue = delDia.some((x) => x.min === valor.hora);
    if (!sigue && elegidoAntes.current?.hora === valor.hora) alElegir({ fecha: valor.fecha, hora: null, perdido: true });
    elegidoAntes.current = valor;
  }, [calendario, delDia, valor, alElegir]);

  useEffect(() => {
    const el = tira.current?.querySelector('[aria-pressed="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [fechaVista]);

  if (!calendario) {
    return (
      <div className="selector-horario" aria-busy="true">
        <div className="dias desplazable-x">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="dia esqueleto" />
          ))}
        </div>
        <div className="horarios">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="horario esqueleto" />
          ))}
        </div>
      </div>
    );
  }

  if (!calendario.some((d) => d.libres.length)) {
    return (
      <Vacio icono="event_busy" titulo="No quedan horarios libres">
        En los próximos {dias} días no hay lugar para {servicio.nombre.toLowerCase()}
        {personaId && personaId !== 'cualquiera' ? ' con esa persona. Probá con otra.' : '.'}
      </Vacio>
    );
  }

  const grupos = delDia.reduce((acc, x) => {
    const g = franja(x.min);
    (acc[g] ??= []).push(x);
    return acc;
  }, {});

  return (
    <div className="selector-horario">
      <div className="dias desplazable-x" ref={tira} role="group" aria-label="Elegí el día">
        {calendario.map(({ fecha, libres }, i) => {
          const [, m, d] = fecha.split('-').map(Number);
          const nuevoMes = i === 0 || d === 1;
          const elegido = fecha === fechaVista;
          return (
            <div key={fecha} className="dia-envoltura">
              <span className="dia-mes t-etiqueta apagado" aria-hidden="true">
                {nuevoMes ? NOMBRES_MES[m - 1].slice(0, 3) : ' '}
              </span>
              <button
                type="button"
                className="dia"
                aria-pressed={elegido}
                disabled={!libres.length}
                aria-label={`${fechaLarga(fecha)}${libres.length ? `, ${libres.length} horarios` : ', sin lugar'}`}
                onClick={() => alElegir({ fecha, hora: null })}
              >
                <span className="dia-nombre">{i === 0 ? 'hoy' : NOMBRES_DIA[diaSemana(fecha)].slice(0, 3)}</span>
                <span className="dia-numero numeros">{d}</span>
              </button>
            </div>
          );
        })}
      </div>

      <p className="t-titulo selector-fecha">{fechaVista && fechaLarga(fechaVista)}</p>

      {delDia.length === 0 ? (
        <p className="t-cuerpo apagado">Ese día no tiene horarios libres.</p>
      ) : (
        Object.entries(grupos).map(([nombre, lista]) => (
          <section key={nombre} className="franja">
            <h4 className="t-etiqueta apagado franja-titulo">
              <Icono n={nombre === 'Mañana' ? 'today' : nombre === 'Tarde' ? 'schedule' : 'hourglass_top'} tam={16} />
              {nombre}
            </h4>
            <div className="horarios" role="group" aria-label={`Horarios de la ${nombre.toLowerCase()}`}>
              {lista.map((x) => (
                <button
                  key={x.min}
                  type="button"
                  className="horario numeros"
                  aria-pressed={valor?.hora === x.min}
                  onClick={() => alElegir({ fecha: fechaVista, hora: x.min, personas: x.personas })}
                >
                  {aHora(x.min)}
                  {staff && personas.length > 1 && <span className="horario-cupo">{x.personas.length}</span>}
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
