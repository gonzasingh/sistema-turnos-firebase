import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { Avatar, Boton, BotonIcono, Chip, Icono, Segmentado, Vacio } from '../ui/index.jsx';
import { EstadoTurno, tonoPersona } from './comun.jsx';
import DetalleTurno from './DetalleTurno.jsx';
import GoogleCalendar from './GoogleCalendar.jsx';
import NuevoTurno from './NuevoTurno.jsx';
import { estaBloqueado, rangosDelDia } from '../../../compartido/agenda.js';
import { NOMBRES_DIA, NOMBRES_MES, aHora, aMin, diaSemana, fechaLarga, inicioSemana, sumarDias } from '../../../compartido/fechas.js';

const ESCALA = 1.5;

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

const inicioMes = (fecha) => `${fecha.slice(0, 7)}-01`;

function moverMes(fecha, n) {
  const [a, m] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
}

function Mes({ desde, mes, turnos, equipo, hoy, alElegir }) {
  return (
    <div className="mes">
      <div className="mes-semana mes-nombres" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="t-etiqueta apagado">
            {NOMBRES_DIA[(i + 1) % 7].slice(0, 3)}
          </span>
        ))}
      </div>
      <div className="mes-semana mes-dias">
        {Array.from({ length: 42 }, (_, i) => sumarDias(desde, i)).map((d, i, todos) => {
          if (i >= 35 && todos[35].slice(0, 7) !== mes) return null;
          const del = turnos.filter((t) => t.fecha === d);
          return (
            <button
              key={d}
              type="button"
              className={`mes-dia ${d.slice(0, 7) !== mes ? 'otro-mes' : ''} ${d === hoy ? 'es-hoy' : ''}`}
              aria-label={`${fechaLarga(d)}, ${del.length} ${del.length === 1 ? 'turno' : 'turnos'}`}
              onClick={() => alElegir(d)}
            >
              <span className="mes-numero numeros">{Number(d.slice(8))}</span>
              {del.length > 0 && (
                <>
                  <span className="mes-cantidad numeros">
                    {del.length} <span className="solo-ancho">{del.length === 1 ? 'turno' : 'turnos'}</span>
                  </span>
                  <span className="mes-puntos" aria-hidden="true">
                    {equipo
                      .filter((p) => del.some((t) => t.personaId === p.id))
                      .slice(0, 5)
                      .map((p) => (
                        <span key={p.id} className={`tono-${tonoPersona(equipo, p.id)}`} style={{ flexGrow: del.filter((t) => t.personaId === p.id).length }} />
                      ))}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TarjetaAgenda({ t, equipo, alAbrir, compacta = false }) {
  const tono = tonoPersona(equipo, t.personaId);
  return (
    <button type="button" className={`turno-item turno-${t.estado} ${!t.visto && t.estado !== 'cancelado' ? 'es-nuevo' : ''}`} onClick={() => alAbrir(t)}>
      <span className="turno-item-hora numeros">
        <span className="t-titulo">{aHora(t.hora)}</span>
        <span className="t-chico apagado">{aHora(t.hora + t.duracion)}</span>
      </span>
      <span className="fila-texto">
        <span className="t-titulo">
          {t.cliente.nombre}
          {!t.visto && t.estado !== 'cancelado' && <span className="insignia insignia-nuevo turno-nuevo">Nuevo</span>}
        </span>
        <span className="t-chico apagado">
          {t.servicioNombre}
          {!compacta && ` · ${t.personaNombre}`}
        </span>
      </span>
      {t.estado !== 'confirmado' && <EstadoTurno estado={t.estado} />}
      {!compacta && <Avatar nombre={t.personaNombre} tam={32} tono={tono} />}
    </button>
  );
}

function LineaDeTiempo({ fecha, equipo, turnos, bloqueos, ahora, alAbrir, alCrear, intervalo }) {
  const [inicio, fin] = rangoDelDia(equipo, fecha, turnos);
  const alto = (fin - inicio) * ESCALA;
  const horas = [];
  for (let m = inicio; m <= fin; m += 60) horas.push(m);
  const esHoy = fecha === ahora.fecha && ahora.min >= inicio && ahora.min <= fin;

  return (
    <div className="linea" style={{ '--columnas': equipo.length }}>
      <div className="linea-cabeza">
        <span />
        {equipo.map((p) => (
          <span key={p.id} className="linea-persona">
            <Avatar nombre={p.nombre} foto={p.foto} tam={28} tono={tonoPersona(equipo, p.id)} />
            <span className="t-titulo">{p.nombre}</span>
            <span className="t-chico apagado numeros">{turnos.filter((t) => t.personaId === p.id && t.estado !== 'cancelado').length}</span>
          </span>
        ))}
      </div>
      <div className="linea-cuerpo" style={{ height: alto }}>
        <div className="linea-horas">
          {horas.map((m) => (
            <span key={m} className="linea-hora t-chico apagado numeros" style={{ top: (m - inicio) * ESCALA }}>
              {aHora(m)}
            </span>
          ))}
        </div>
        {equipo.map((p) => {
          const rangos = rangosDelDia(p, fecha);
          const bloqueosPersona = bloqueos.filter((b) => (!b.personaId || b.personaId === p.id) && fecha >= b.desde && fecha <= b.hasta);
          return (
            <div
              key={p.id}
              className="linea-columna"
              onClick={(e) => {
                if (e.target !== e.currentTarget && !e.target.classList.contains('linea-abierto')) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                const min = inicio + Math.floor(y / ESCALA / intervalo) * intervalo;
                if (rangos.some((r) => min >= aMin(r.desde) && min < aMin(r.hasta)) && !estaBloqueado(bloqueos, p.id, fecha, min, min + intervalo)) {
                  alCrear({ personaId: p.id, fecha, hora: min });
                }
              }}
            >
              {horas.map((m) => (
                <span key={m} className="linea-guia" style={{ top: (m - inicio) * ESCALA }} />
              ))}
              {rangos.map((r) => (
                <span
                  key={r.desde}
                  className="linea-abierto"
                  style={{ top: (aMin(r.desde) - inicio) * ESCALA, height: (aMin(r.hasta) - aMin(r.desde)) * ESCALA }}
                />
              ))}
              {bloqueosPersona.map((b, i) => {
                const a = b.horaDesde ? aMin(b.horaDesde) : inicio;
                const z = b.horaHasta ? aMin(b.horaHasta) : fin;
                return (
                  <span key={i} className="linea-bloqueo t-chico" style={{ top: (Math.max(a, inicio) - inicio) * ESCALA, height: (Math.min(z, fin) - Math.max(a, inicio)) * ESCALA }}>
                    <Icono n="block" tam={16} /> {b.motivo || 'Bloqueado'}
                  </span>
                );
              })}
              {turnos
                .filter((t) => t.personaId === p.id)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`bloque tono-${tonoPersona(equipo, p.id)} turno-${t.estado} ${!t.visto && t.estado !== 'cancelado' ? 'es-nuevo' : ''}`}
                    style={{ top: (t.hora - inicio) * ESCALA, height: Math.max(t.duracion * ESCALA - 3, 22) }}
                    onClick={() => alAbrir(t)}
                  >
                    <span className="bloque-linea">
                      <span className="numeros bloque-hora">{aHora(t.hora)}</span>
                      <span className="bloque-nombre">{t.cliente.nombre}</span>
                    </span>
                    {t.duracion >= 30 && <span className="bloque-servicio">{t.servicioNombre}</span>}
                  </button>
                ))}
            </div>
          );
        })}
        {esHoy && (
          <div className="linea-ahora" style={{ top: (ahora.min - inicio) * ESCALA }}>
            <span className="linea-ahora-hora numeros">{aHora(ahora.min)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Agenda() {
  const { negocio, catalogo, ahora } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const [fecha, setFecha] = useState(params.get('fecha') ?? ahora.fecha);
  const [vista, setVista] = useState('dia');
  const [filtro, setFiltro] = useState('todos');
  const [cancelados, setCancelados] = useState(false);
  const [turnos, setTurnos] = useState(null);
  const [seleccionId, setSeleccionId] = useState(params.get('turno'));
  const [detalleAbierto, setDetalleAbierto] = useState(Boolean(params.get('turno')));
  const [nuevo, setNuevo] = useState(null);
  const [calendario, setCalendario] = useState(false);
  const [ancho, setAncho] = useState(() => window.matchMedia('(min-width: 840px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 840px)');
    const f = () => setAncho(mq.matches);
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);

  useEffect(() => {
    const f = params.get('fecha');
    const t = params.get('turno');
    if (f) setFecha(f);
    if (t) {
      setSeleccionId(t);
      setDetalleAbierto(true);
    }
    if (f || t) setParams({}, { replace: true });
  }, [params, setParams]);

  const desde = vista === 'dia' ? fecha : inicioSemana(vista === 'mes' ? inicioMes(fecha) : fecha);
  const hasta = vista === 'dia' ? fecha : sumarDias(desde, vista === 'mes' ? 41 : 6);

  useEffect(() => {
    setTurnos(null);
    return datos.escucharTurnos(negocio.id, desde, hasta, setTurnos);
  }, [negocio.id, desde, hasta]);

  const equipoVisible = useMemo(() => {
    const activos = catalogo.equipo.filter((p) => p.activo !== false || turnos?.some((t) => t.personaId === p.id));
    return filtro === 'todos' ? activos : activos.filter((p) => p.id === filtro);
  }, [catalogo.equipo, filtro, turnos]);

  const visibles = (turnos ?? []).filter(
    (t) => (filtro === 'todos' || t.personaId === filtro) && (cancelados || t.estado !== 'cancelado')
  );
  const cantCancelados = (turnos ?? []).filter((t) => t.estado === 'cancelado' && (filtro === 'todos' || t.personaId === filtro)).length;
  const activos = visibles.filter((t) => t.estado !== 'cancelado' && (vista !== 'mes' || t.fecha.slice(0, 7) === fecha.slice(0, 7)));
  const nuevos = activos.filter((t) => !t.visto).length;
  const seleccionado = turnos?.find((t) => t.id === seleccionId) ?? null;

  const mover = (n) => setFecha(vista === 'mes' ? moverMes(fecha, n) : sumarDias(fecha, vista === 'dia' ? n : n * 7));
  const unidad = { dia: 'Día', semana: 'Semana', mes: 'Mes' }[vista];
  const abrir = (t) => {
    setSeleccionId(t.id);
    setDetalleAbierto(true);
  };

  const titulo =
    vista === 'dia'
      ? fecha === ahora.fecha
        ? 'Hoy'
        : fecha === sumarDias(ahora.fecha, 1)
          ? 'Mañana'
          : fechaLarga(fecha)
      : vista === 'mes'
        ? `${NOMBRES_MES[Number(fecha.slice(5, 7)) - 1]} ${fecha.slice(0, 4)}`
        : `${Number(desde.slice(8))} ${NOMBRES_MES[Number(desde.slice(5, 7)) - 1].slice(0, 3)} – ${Number(hasta.slice(8))} ${NOMBRES_MES[Number(hasta.slice(5, 7)) - 1].slice(0, 3)}`;

  const dias = vista === 'semana' ? Array.from({ length: 7 }, (_, i) => sumarDias(desde, i)) : [fecha];

  return (
    <div className="pagina agenda">
      <header className="agenda-cabecera">
        <div className="agenda-titulo">
          <h1 className="t-titular capitalizar">{titulo}</h1>
          <p className="t-cuerpo apagado numeros">
            {turnos == null
              ? 'Cargando…'
              : `${activos.length} ${activos.length === 1 ? 'turno' : 'turnos'}${nuevos ? ` · ${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'}` : ''}${vista === 'dia' && fecha !== ahora.fecha && fecha !== sumarDias(ahora.fecha, 1) ? '' : vista === 'dia' ? ` · ${fechaLarga(fecha)}` : ''}`}
          </p>
        </div>
        <div className="agenda-controles">
          <div className="agenda-nav">
            <BotonIcono icono="chevron_left" etiqueta={`${unidad} anterior`} onClick={() => mover(-1)} />
            <Boton variante="borde" tam="c" disabled={fecha === ahora.fecha} onClick={() => setFecha(ahora.fecha)}>
              Hoy
            </Boton>
            <BotonIcono icono="chevron_right" etiqueta={`${unidad} siguiente`} onClick={() => mover(1)} />
            <label className="agenda-fecha">
              <Icono n="calendar_month" tam={22} />
              <span className="solo-lector">Ir a una fecha</span>
              <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
            </label>
          </div>
          <Segmentado
            etiqueta="Vista"
            valor={vista}
            alCambiar={setVista}
            opciones={[
              { valor: 'dia', texto: 'Día' },
              { valor: 'semana', texto: 'Semana' },
              { valor: 'mes', texto: 'Mes' }
            ]}
          />
          <Boton variante="tonal" icono="calendar_add_on" onClick={() => setCalendario(true)}>
            Google Calendar
          </Boton>
          <Boton icono="add" className="agenda-nuevo-ancho" onClick={() => setNuevo({ fecha })}>
            Nuevo turno
          </Boton>
        </div>
      </header>

      <div className="agenda-filtros desplazable-x">
        {catalogo.equipo.length > 1 && (
          <>
            <Chip seleccionado={filtro === 'todos'} onClick={() => setFiltro('todos')}>
              Todos
            </Chip>
            {catalogo.equipo.map((p) => (
              <Chip key={p.id} seleccionado={filtro === p.id} onClick={() => setFiltro(filtro === p.id ? 'todos' : p.id)}>
                {p.nombre}
              </Chip>
            ))}
            <span className="separador-v" aria-hidden="true" />
          </>
        )}
        {vista !== 'mes' && (
          <Chip seleccionado={cancelados} icono="event_busy" onClick={() => setCancelados(!cancelados)}>
            Cancelados{cantCancelados ? ` (${cantCancelados})` : ''}
          </Chip>
        )}
      </div>

      {turnos == null ? (
        <div className="lista-esqueleto">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="esqueleto" style={{ height: 68 }} />
          ))}
        </div>
      ) : vista === 'mes' ? (
        <Mes
          desde={desde}
          mes={fecha.slice(0, 7)}
          turnos={visibles.filter((t) => t.estado !== 'cancelado')}
          equipo={catalogo.equipo}
          hoy={ahora.fecha}
          alElegir={(d) => {
            setFecha(d);
            setVista('dia');
          }}
        />
      ) : vista === 'dia' && ancho && equipoVisible.length > 0 ? (
        <LineaDeTiempo
          fecha={fecha}
          equipo={equipoVisible}
          turnos={visibles}
          bloqueos={catalogo.bloqueos}
          ahora={ahora}
          alAbrir={abrir}
          alCrear={(v) => setNuevo(v)}
          intervalo={negocio.reservas?.intervaloMin ?? 30}
        />
      ) : vista === 'semana' && ancho ? (
        <div className="semana">
          {dias.map((d) => {
            const del = visibles.filter((t) => t.fecha === d);
            return (
              <section key={d} className={`semana-dia ${d === ahora.fecha ? 'es-hoy' : ''}`}>
                <button type="button" className="semana-cabeza" onClick={() => { setFecha(d); setVista('dia'); }}>
                  <span className="t-etiqueta apagado">{NOMBRES_DIA[diaSemana(d)].slice(0, 3)}</span>
                  <span className="semana-numero numeros">{Number(d.slice(8))}</span>
                  <span className="t-chico apagado numeros">{del.filter((t) => t.estado !== 'cancelado').length || '—'}</span>
                </button>
                <div className="semana-lista">
                  {del.map((t) => (
                    <button key={t.id} type="button" className={`mini tono-${tonoPersona(catalogo.equipo, t.personaId)} turno-${t.estado} ${!t.visto && t.estado !== 'cancelado' ? 'es-nuevo' : ''}`} onClick={() => abrir(t)}>
                      <span className="numeros t-etiqueta">{aHora(t.hora)}</span>
                      <span className="mini-nombre">{t.cliente.nombre}</span>
                      <span className="mini-servicio">{t.servicioNombre}</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : visibles.length === 0 ? (
        <Vacio icono="event_available" titulo={vista === 'dia' ? 'No hay turnos este día' : 'No hay turnos esta semana'} accion={<Boton variante="tonal" icono="add" onClick={() => setNuevo({ fecha })}>Cargar un turno</Boton>}>
          Las reservas que entren desde la web aparecen acá solas.
        </Vacio>
      ) : (
        <div className="agenda-lista">
          {dias.map((d) => {
            const del = visibles.filter((t) => t.fecha === d);
            if (!del.length) return null;
            const indiceAhora = d === ahora.fecha ? del.findIndex((t) => t.hora + t.duracion > ahora.min) : -1;
            return (
              <section key={d} className="agenda-grupo">
                {vista === 'semana' && <h2 className="t-titulo capitalizar agenda-grupo-titulo">{fechaLarga(d)}</h2>}
                <ul className="lista-grupo">
                  {del.map((t, i) => (
                    <li key={t.id} className={i === indiceAhora ? 'con-ahora' : ''}>
                      {i === indiceAhora && (
                        <span className="marca-ahora t-etiqueta numeros">
                          <span className="punto-vivo" /> Ahora · {aHora(ahora.min)}
                        </span>
                      )}
                      <TarjetaAgenda t={t} equipo={catalogo.equipo} alAbrir={abrir} compacta={filtro !== 'todos'} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <Boton icono="add" tam="g" className="fab" onClick={() => setNuevo({ fecha })}>
        Nuevo
      </Boton>

      <GoogleCalendar negocio={negocio} abierta={calendario} alCerrar={() => setCalendario(false)} />
      <DetalleTurno turno={seleccionado} abierta={detalleAbierto && Boolean(seleccionado)} negocio={negocio} catalogo={catalogo} alCerrar={() => setDetalleAbierto(false)} />
      <NuevoTurno
        abierta={Boolean(nuevo)}
        inicial={nuevo}
        negocio={negocio}
        catalogo={catalogo}
        alCerrar={(r) => {
          setNuevo(null);
          if (r) setFecha(r.fecha);
        }}
      />
    </div>
  );
}
