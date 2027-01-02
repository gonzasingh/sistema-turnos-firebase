import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { Avatar, Boton, BotonIcono, Chip, Icono, Segmentado, Vacio } from '../ui/index.jsx';
import { plural } from '../formato.js';
import BorrarVarios from './Borrar.jsx';
import { Campana, EstadoTurno, InsigniaCobro, ModoCabecera, tonoPersona } from './comun.jsx';
import CostadoDia from './CostadoDia.jsx';
import DetalleTurno from './DetalleTurno.jsx';
import GoogleCalendar from './GoogleCalendar.jsx';
import LineaDeTiempo from './LineaDeTiempo.jsx';
import NuevoTurno from './NuevoTurno.jsx';
import Transferencias from './Transferencias.jsx';
import { seBorra } from '../../../compartido/limpieza.js';
import { NOMBRES_DIA, NOMBRES_MES, aHora, diaSemana, fechaLarga, inicioSemana, sumarDias } from '../../../compartido/fechas.js';

function useAncho(minimo) {
  const [cumple, setCumple] = useState(() => window.matchMedia(`(min-width: ${minimo}px)`).matches);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${minimo}px)`);
    const mirar = () => setCumple(mq.matches);
    mirar();
    mq.addEventListener('change', mirar);
    return () => mq.removeEventListener('change', mirar);
  }, [minimo]);
  return cumple;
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
      <InsigniaCobro turno={t} />
      {!compacta && <Avatar nombre={t.personaNombre} tam={32} tono={tono} />}
    </button>
  );
}

const VISTAS = [
  { valor: 'dia', texto: 'Día' },
  { valor: 'semana', texto: 'Semana' },
  { valor: 'mes', texto: 'Mes' }
];

export default function Agenda() {
  const { negocio, catalogo, transferencias, ahora } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const [fecha, setFecha] = useState(params.get('fecha') ?? ahora.fecha);
  const [vista, setVista] = useState('dia');
  const [filtro, setFiltro] = useState('todos');
  const [cancelados, setCancelados] = useState(false);
  const [borrarCancelados, setBorrarCancelados] = useState(false);
  const [todosCancelados, setTodosCancelados] = useState(null);
  const [turnos, setTurnos] = useState(null);
  const [seleccionId, setSeleccionId] = useState(params.get('turno'));
  const [detalleAbierto, setDetalleAbierto] = useState(false);
  const [nuevo, setNuevo] = useState(null);
  const [calendario, setCalendario] = useState(false);
  const ancho = useAncho(840);
  const conCostado = useAncho(1200);

  useEffect(() => {
    const f = params.get('fecha');
    const t = params.get('turno');
    if (f) setFecha(f);
    if (t) {
      setSeleccionId(t);
      setDetalleAbierto(!conCostado);
      if (conCostado) {
        setVista('dia');
        datos.marcarVisto(negocio.id, t).catch(() => {});
      }
      if (params.has('cancelado')) setCancelados(true);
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

  const personas = useMemo(() => [{ valor: 'todos', texto: 'Todos' }, ...catalogo.equipo.map((p) => ({ valor: p.id, texto: p.nombre.split(' ')[0] }))], [catalogo.equipo]);

  const visibles = (turnos ?? []).filter(
    (t) => (filtro === 'todos' || t.personaId === filtro) && (cancelados || t.estado !== 'cancelado')
  );
  // Horarios guardados a quien tiene que transferir: todavía no son turnos, pero no están libres.
  const esperas = transferencias.filter((t) => t.fecha >= desde && t.fecha <= hasta && (filtro === 'todos' || t.personaId === filtro));
  const cantCancelados = (turnos ?? []).filter((t) => t.estado === 'cancelado' && (filtro === 'todos' || t.personaId === filtro)).length;
  const activos = visibles.filter((t) => t.estado !== 'cancelado' && (vista !== 'mes' || t.fecha.slice(0, 7) === fecha.slice(0, 7)));
  const nuevos = activos.filter((t) => !t.visto).length;
  const alCostado = conCostado && vista === 'dia';
  const enPie = activos.filter((t) => t.estado === 'confirmado');
  const siguiente = enPie.find((t) => t.fecha > ahora.fecha || t.hora + t.duracion > ahora.min) ?? enPie[0] ?? activos[0];
  const seleccionado = turnos?.find((t) => t.id === seleccionId) ?? null;
  const enFicha = visibles.find((t) => t.id === seleccionId) ?? siguiente ?? null;

  const irA = (f) => {
    setFecha(f);
    setSeleccionId(null);
    setDetalleAbierto(false);
  };
  const abrirBorrar = () => {
    setTodosCancelados(null);
    setBorrarCancelados(true);
    datos.turnosCancelados(negocio.id).then(setTodosCancelados, () => setTodosCancelados([]));
  };
  const conPlata = (todosCancelados ?? []).filter((t) => !seBorra('cancelados', t)).length;
  const mover = (n) => irA(vista === 'mes' ? moverMes(fecha, n) : sumarDias(fecha, vista === 'dia' ? n : n * 7));
  const unidad = { dia: 'Día', semana: 'Semana', mes: 'Mes' }[vista];
  const abrir = (t) => {
    setSeleccionId(t.id);
    if (!alCostado) return setDetalleAbierto(true);
    if (!t.visto) datos.marcarVisto(negocio.id, t.id).catch(() => {});
  };

  const titulo =
    vista === 'dia'
      ? fechaLarga(fecha)
      : vista === 'mes'
        ? `${NOMBRES_MES[Number(fecha.slice(5, 7)) - 1]} ${fecha.slice(0, 4)}`
        : `${Number(desde.slice(8))} ${NOMBRES_MES[Number(desde.slice(5, 7)) - 1].slice(0, 3)} al ${Number(hasta.slice(8))} ${NOMBRES_MES[Number(hasta.slice(5, 7)) - 1].slice(0, 3)}`;

  const dias = vista === 'semana' ? Array.from({ length: 7 }, (_, i) => sumarDias(desde, i)) : [fecha];

  return (
    <div className="pagina agenda">
      <header className="agenda-cabecera">
        <h1 className="t-titular capitalizar">{titulo}</h1>
        {catalogo.equipo.length > 1 && (
          <div className="agenda-personas desplazable-x">
            <Segmentado etiqueta="De quién ver los turnos" valor={filtro} alCambiar={setFiltro} opciones={personas} />
          </div>
        )}
        <Campana />
        <ModoCabecera />
        <Boton icono="add" className="agenda-nuevo-ancho" onClick={() => setNuevo({ fecha })}>
          Nuevo turno
        </Boton>
      </header>

      <div className="agenda-herramientas">
        <div className="agenda-nav">
          <BotonIcono icono="chevron_left" etiqueta={`${unidad} anterior`} onClick={() => mover(-1)} />
          <Boton variante="borde" tam="c" disabled={fecha === ahora.fecha} onClick={() => irA(ahora.fecha)}>
            Hoy
          </Boton>
          <BotonIcono icono="chevron_right" etiqueta={`${unidad} siguiente`} onClick={() => mover(1)} />
          <label className="agenda-fecha">
            <Icono n="calendar_month" tam={20} />
            <span className="solo-lector">Ir a una fecha</span>
            <input type="date" value={fecha} onChange={(e) => e.target.value && irA(e.target.value)} />
          </label>
        </div>
        <Segmentado etiqueta="Vista" valor={vista} alCambiar={setVista} opciones={VISTAS} />
        <p className="agenda-cuenta t-chico apagado numeros">
          {turnos == null ? 'Cargando…' : `${plural(activos.length, 'turno', 'turnos')}${nuevos ? ` · ${plural(nuevos, 'nuevo', 'nuevos')}` : ''}`}
        </p>
        <div className="agenda-extras">
          {vista !== 'mes' && (
            <Chip seleccionado={cancelados} icono="event_busy" title="Ver los turnos cancelados" onClick={() => setCancelados(!cancelados)}>
              Cancelados{cantCancelados ? ` (${cantCancelados})` : ''}
            </Chip>
          )}
          {vista !== 'mes' && cancelados && (
            <Boton variante="tonal" tam="c" icono="delete" title="Borrar turnos cancelados" onClick={abrirBorrar}>
              Borrar
            </Boton>
          )}
          <Boton variante="tonal" tam="c" icono="calendar_add_on" title="Google Calendar" onClick={() => setCalendario(true)}>
            Google Calendar
          </Boton>
        </div>
      </div>

      {vista !== 'mes' && <Transferencias negocio={negocio} lista={esperas} />}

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
            irA(d);
            setVista('dia');
          }}
        />
      ) : vista === 'dia' && ancho && equipoVisible.length > 0 ? (
        <div className="agenda-dia">
          <LineaDeTiempo
            fecha={fecha}
            equipo={equipoVisible}
            turnos={visibles}
            bloqueos={catalogo.bloqueos}
            esperas={esperas.filter((t) => t.vence > Date.now() && !t.sinLugar)}
            ahora={ahora}
            elegido={alCostado ? enFicha?.id : null}
            alAbrir={abrir}
            alCrear={(v) => setNuevo(v)}
            intervalo={negocio.reservas?.intervaloMin ?? 30}
          />
          {alCostado && (
            <CostadoDia
              turno={enFicha}
              turnos={visibles}
              equipo={equipoVisible}
              negocio={negocio}
              alElegir={(t) => setSeleccionId(t.id)}
              alVerTodo={() => setDetalleAbierto(true)}
            />
          )}
        </div>
      ) : vista === 'semana' && ancho ? (
        <div className="semana">
          {dias.map((d) => {
            const del = visibles.filter((t) => t.fecha === d);
            return (
              <section key={d} className={`semana-dia ${d === ahora.fecha ? 'es-hoy' : ''}`}>
                <button type="button" className="semana-cabeza" onClick={() => { irA(d); setVista('dia'); }}>
                  <span className="t-etiqueta apagado">{NOMBRES_DIA[diaSemana(d)].slice(0, 3)}</span>
                  <span className="semana-numero numeros">{Number(d.slice(8))}</span>
                  <span className="t-chico apagado numeros">{del.filter((t) => t.estado !== 'cancelado').length}</span>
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
      <BorrarVarios
        negocio={negocio}
        de="cancelados"
        nombres={['turno cancelado', 'turnos cancelados']}
        titulo="Borrar cancelados"
        lista={todosCancelados}
        opciones={[
          {
            valor: 'estos',
            texto: vista === 'dia' ? 'Los de este día' : 'Los de esta semana',
            detalle: filtro === 'todos' ? 'Los que estás viendo' : `Los de ${personas.find((p) => p.valor === filtro)?.texto}`,
            ids: (turnos ?? []).filter((t) => (filtro === 'todos' || t.personaId === filtro) && seBorra('cancelados', t)).map((t) => t.id)
          },
          { valor: 'pasados', texto: 'Los que ya pasaron', detalle: 'De cualquier fecha anterior' },
          { valor: 'todos', texto: 'Todos', detalle: 'También los de días que vienen' }
        ]}
        abierta={borrarCancelados}
        alCerrar={() => setBorrarCancelados(false)}
      >
        Dejan de contar en los cancelados de Reportes. Los ingresos no cambian.{conPlata > 0 && ` ${conPlata === 1 ? 'Uno se queda porque su seña cuenta' : `${conPlata} se quedan porque su seña cuenta`} en la caja.`}
      </BorrarVarios>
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
