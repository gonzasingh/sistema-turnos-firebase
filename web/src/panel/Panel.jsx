import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { useAhora, useCatalogo } from '../hooks.js';
import { useModoNegocio } from '../modo.js';
import { Boton, BotonModo, Girador, Hoja, Icono, Logo, Vacio } from '../ui/index.jsx';
import Login from '../Login.jsx';
import { ID_EJEMPLO } from '../ejemplo.js';
import { inicioSemana, sumarDias } from '../../../compartido/fechas.js';
import { transferenciasVigentes } from '../../../compartido/cobros.js';
import { AJUSTE_DE, rutaDeNovedad, tipoDeNovedad } from '../../../compartido/novedades.js';
import { permite } from '../../../compartido/planes.js';
import { ContextoNovedades, esperandoRespuesta } from './comun.jsx';
import Isla from './Isla.jsx';
import Novedades, { cuandoFue } from './Novedades.jsx';
import { useNotificaciones } from './notificaciones.js';

const RECIEN = 10 * 60000;
const huella = (t) => [t.estado, t.fecha, t.hora, t.personaId].join('|');

function novedadDe(turno, antes) {
  if (turno.visto || Date.now() - cuandoFue(turno) > RECIEN) return null;
  const tipo = tipoDeNovedad(turno);
  if (!antes) return tipo;
  return antes === huella(turno) || tipo === 'nuevo' ? null : tipo;
}

function useSecciones(voc) {
  return useMemo(
    () => [
      { ruta: '', texto: 'Inicio', icono: 'home', principal: true },
      { ruta: 'agenda', texto: 'Agenda', icono: 'calendar_month', principal: true },
      { ruta: 'clientes', texto: voc.clientes, icono: 'group', principal: true },
      { ruta: 'caja', texto: 'Caja', icono: 'account_balance_wallet', principal: true },
      { ruta: 'reportes', texto: 'Reportes', icono: 'bar_chart' },
      { ruta: 'servicios', texto: voc.servicios, icono: 'sell' },
      { ruta: 'equipo', texto: 'Equipo', icono: 'badge' },
      { ruta: 'horarios', texto: 'Horarios', icono: 'schedule', incluye: ['bloqueos'] },
      { ruta: 'whatsapp', texto: 'WhatsApp', icono: 'chat', incluye: ['mensajes', 'asistente', 'chats'] },
      { ruta: 'negocio', texto: 'Mi negocio', icono: 'storefront' }
    ],
    [voc]
  );
}

function Destino({ s, base, insignia, activo, alNavegar }) {
  return (
    <Link to={s.ruta ? `${base}/${s.ruta}` : base} className={`destino ${activo ? 'active' : ''}`} aria-current={activo ? 'page' : undefined} onClick={alNavegar}>
      <span className="destino-indicador">
        <Icono n={s.icono} tam={22} />
        {insignia > 0 && <span className="destino-insignia numeros">{insignia > 99 ? '99+' : insignia}</span>}
      </span>
      <span className="destino-texto">{s.texto}</span>
    </Link>
  );
}

export default function Panel() {
  const negocio = useOutletContext();
  const [usuario, setUsuario] = useState(undefined);
  const { modo, alternar } = useModoNegocio();
  useEffect(() => datos.sesion(setUsuario), []);

  if (usuario === undefined) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
  if (!usuario) {
    return <Login titulo={negocio.nombre} detalle="Panel del negocio" marca={<Logo negocio={negocio} className="logo-g" />} modo={modo} alCambiarModo={alternar} />;
  }
  if (usuario.negocioId !== negocio.id && usuario.negocioId !== '*') {
    return (
      <main className="pantalla-centro">
        <Vacio icono="lock" titulo="Tu usuario no tiene acceso a este negocio" accion={<Boton variante="tonal" onClick={datos.salir}>Salir</Boton>}>
          Entraste como {usuario.usuario ?? usuario.email}. Pedile acceso a quien te dio el turnero.
        </Vacio>
      </main>
    );
  }
  return <Estructura negocio={negocio} usuario={usuario} />;
}

function Estructura({ negocio, usuario }) {
  const voc = negocio.voc;
  const base = `/${negocio.id}/panel`;
  const secciones = useSecciones(voc);
  const { catalogo, error } = useCatalogo(negocio.id);
  const ahora = useAhora(negocio.zonaHoraria);
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const { modo, alternar } = useModoNegocio();
  const [mas, setMas] = useState(false);
  const [proximos, setProximos] = useState([]);
  const [mensajes, setMensajes] = useState([]);
  const [charlas, setCharlas] = useState([]);
  const [esperas, setEsperas] = useState({});
  const [cola, setCola] = useState([]);
  const [viendo, setViendo] = useState(false);
  const conocidos = useRef(null);
  const avisos = useNotificaciones(negocio.id);
  const elegidos = useRef(avisos.ajustes);
  elegidos.current = avisos.ajustes;
  const conAgente = permite(negocio, 'agente');
  const conCobros = permite(negocio, 'cobros');
  const ayer = sumarDias(ahora.fecha, -1);
  const lunes = inicioSemana(ahora.fecha);
  const desde = lunes < ayer ? lunes : ayer;
  const hasta = sumarDias(ahora.fecha, Math.max(90, negocio.reservas?.diasVista ?? 0));

  useLayoutEffect(() => {
    document.body.classList.add('en-panel');
    return () => document.body.classList.remove('en-panel');
  }, []);

  useEffect(() => {
    conocidos.current = null;
    return datos.escucharTurnos(negocio.id, desde, hasta, (lista) => {
      const antes = conocidos.current;
      conocidos.current = new Map(lista.map((t) => [t.id, huella(t)]));
      setProximos(lista);
      if (!antes) return;
      const nuevas = lista
        .map((turno) => ({ turno, tipo: novedadDe(turno, antes.get(turno.id)) }))
        .filter(({ tipo }) => tipo && elegidos.current[AJUSTE_DE[tipo]])
        .map((n) => ({ ...n, clave: `${n.turno.id}-${huella(n.turno)}` }));
      if (nuevas.length) setCola((c) => [...c, ...nuevas]);
    });
  }, [negocio.id, desde, hasta]);
  useEffect(() => datos.escucharMensajes(negocio.id, setMensajes), [negocio.id]);
  useEffect(() => {
    if (!conAgente) return setCharlas([]);
    return datos.escucharConversaciones(negocio.id, setCharlas, () => setCharlas([]));
  }, [negocio.id, conAgente]);

  useEffect(() => {
    if (!conCobros) return setEsperas({});
    let antes = null;
    return datos.escucharTransferencias(
      negocio.id,
      (lista) => {
        const previas = antes;
        antes = lista;
        setEsperas(lista);
        if (!previas || !elegidos.current[AJUSTE_DE.transferencia]) return;
        // Avisa cuando alguien reserva y cuando dice que ya transfirió.
        const nuevas = Object.entries(lista).filter(([id, t]) => !previas[id] || (t.avisado && !previas[id].avisado));
        if (nuevas.length) setCola((c) => [...c, ...nuevas.map(([id, t]) => ({ tipo: 'transferencia', turno: { id, ...t, porTransferir: true }, clave: `${id}-${t.avisado ?? ''}` }))]);
      },
      () => setEsperas({})
    );
  }, [negocio.id, conCobros]);
  // Los pagos online de antes de que se guardara cuánto llegó: el servidor lo busca en Mercado Pago y los ingresos se corrigen solos.
  const sinNeto = proximos.some((t) => [t.sena, t.pago].some((c) => c?.online && c.neto == null));
  useEffect(() => {
    if (sinNeto) datos.completarNetos({ negocioId: negocio.id }).catch(() => {});
  }, [negocio.id, sinNeto]);

  const transferencias = useMemo(() => transferenciasVigentes(esperas), [esperas, ahora.min]);

  const sinVer = useMemo(
    () => proximos.filter((t) => !t.visto && tipoDeNovedad(t)).sort((a, b) => cuandoFue(b) - cuandoFue(a)),
    [proximos]
  );
  const novedades = useMemo(() => ({ cuantas: sinVer.length, abrir: () => setViendo(true) }), [sinVer.length]);

  const verTurno = useCallback(
    (t) => {
      setViendo(false);
      if (t.porTransferir) return navegar(base);
      if (!t.visto) datos.marcarVisto(negocio.id, t.id).catch(() => {});
      navegar(rutaDeNovedad(negocio.id, t.id, t.fecha, t.estado === 'cancelado'));
    },
    [negocio.id, base, navegar]
  );

  useEffect(() => {
    if (sinVer.length) navigator.setAppBadge?.(sinVer.length).catch(() => {});
    else navigator.clearAppBadge?.().catch(() => {});
  }, [sinVer.length]);

  useEffect(() => {
    const trabajador = navigator.serviceWorker;
    if (!trabajador) return;
    const ir = (e) => {
      const ruta = e.data?.irA;
      if (typeof ruta === 'string' && ruta.startsWith(base)) navegar(ruta);
    };
    trabajador.addEventListener('message', ir);
    return () => trabajador.removeEventListener('message', ir);
  }, [base, navegar]);

  const salir = () => avisos.alSalir().finally(datos.salir);

  const nuevos = proximos.filter((t) => !t.visto && t.estado !== 'cancelado').length;
  const fallidos = mensajes.filter((m) => m.estado === 'fallido').length;
  const esperando = esperandoRespuesta(charlas);
  const insignias = { '': transferencias.filter((t) => t.avisado).length, agenda: nuevos, whatsapp: fallidos + esperando };
  const ruta = ubicacion.pathname.slice(base.length).replace(/^\/|\/$/g, '');
  const actual = secciones.find((s) => s.ruta === ruta || s.incluye?.includes(ruta));
  const ejemplo = negocio.id === ID_EJEMPLO;
  const publica = ejemplo || import.meta.env.VITE_DEMO ? { como: Link, to: `/${negocio.id}` } : { como: 'a', href: `/${negocio.id}`, target: '_blank', rel: 'noreferrer' };
  const { como: Publica, ...haciaPublica } = publica;
  const enMas = Boolean(actual && !actual.principal);

  return (
    <ContextoNovedades.Provider value={novedades}>
      <div className="panel">
        <nav className="riel" aria-label="Secciones">
          <div className="riel-marca">
            <Logo negocio={negocio} />
            <span className="t-titulo riel-nombre">{negocio.nombre}</span>
          </div>
          <div className="riel-destinos">
            {secciones.map((s) => (
              <Destino key={s.ruta} s={s} base={base} activo={s === actual} insignia={insignias[s.ruta]} />
            ))}
          </div>
          <div className="riel-pie">
            {usuario.rol === 'admin' && (
              <Link to="/admin" className="destino">
                <span className="destino-indicador">
                  <Icono n="apps" tam={22} />
                </span>
                <span className="destino-texto">Todos los turneros</span>
              </Link>
            )}
            <Publica className="destino" {...haciaPublica}>
              <span className="destino-indicador">
                <Icono n="open_in_new" tam={22} />
              </span>
              <span className="destino-texto">Página de reservas</span>
            </Publica>
            {!ejemplo && (
              <button type="button" className="destino" onClick={salir}>
                <span className="destino-indicador">
                  <Icono n="logout" tam={22} />
                </span>
                <span className="destino-texto">Salir</span>
              </button>
            )}
          </div>
        </nav>

        <div className="panel-principal">
          {error ? (
            <div className="pantalla-centro">
              <Vacio icono="error" titulo="No pudimos cargar el panel">
                {error}
              </Vacio>
            </div>
          ) : !catalogo ? (
            <div className="pantalla-centro">
              <Girador tam={48} />
            </div>
          ) : (
            <Outlet context={{ negocio, usuario, catalogo, proximos, mensajes, charlas, transferencias, ahora, base }} />
          )}
        </div>

        <nav className="barra-nav" aria-label="Secciones">
          {secciones
            .filter((s) => s.principal)
            .map((s) => (
              <Destino key={s.ruta} s={s} base={base} activo={s === actual} insignia={insignias[s.ruta]} />
            ))}
          <button type="button" className={`destino ${enMas ? 'active' : ''}`} onClick={() => setMas(true)} aria-current={enMas ? 'page' : undefined}>
            <span className="destino-indicador">
              <Icono n={enMas ? actual.icono : 'apps'} tam={22} />
            </span>
            <span className="destino-texto">{enMas ? actual.texto : 'Más'}</span>
          </button>
        </nav>

        <Hoja abierta={mas} alCerrar={() => setMas(false)} titulo={negocio.nombre} subtitulo={usuario.usuario ?? usuario.email}>
          <div className="mas-modo">
            <BotonModo modo={modo} alCambiar={alternar} />
          </div>
          <div className="mas-grilla">
            {secciones
              .filter((s) => !s.principal)
              .map((s) => (
                <Link key={s.ruta} to={`${base}/${s.ruta}`} className={`mas-item ${s === actual ? 'active' : ''}`} onClick={() => setMas(false)}>
                  <span className="mas-icono">
                    <Icono n={s.icono} tam={24} />
                  </span>
                  <span>{s.texto}</span>
                </Link>
              ))}
            <Publica className="mas-item" {...haciaPublica}>
              <span className="mas-icono">
                <Icono n="open_in_new" tam={24} />
              </span>
              <span>Página de reservas</span>
            </Publica>
            {usuario.rol === 'admin' && (
              <Link to="/admin" className="mas-item">
                <span className="mas-icono">
                  <Icono n="apps" tam={24} />
                </span>
                <span>Todos los turneros</span>
              </Link>
            )}
            {!ejemplo && (
              <button type="button" className="mas-item" onClick={salir}>
                <span className="mas-icono">
                  <Icono n="logout" tam={24} />
                </span>
                <span>Salir</span>
              </button>
            )}
          </div>
        </Hoja>
        <Novedades
          abierta={viendo}
          alCerrar={() => setViendo(false)}
          lista={sinVer}
          avisos={avisos}
          demo={datos.modo === 'demo'}
          alVer={verTurno}
          alMarcarTodas={() => sinVer.forEach((t) => datos.marcarVisto(negocio.id, t.id).catch(() => {}))}
        />
        <Isla cola={cola} alVer={verTurno} alVerTodas={() => setViendo(true)} alVaciar={() => setCola([])} />
      </div>
    </ContextoNovedades.Provider>
  );
}
