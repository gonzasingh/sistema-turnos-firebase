import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { useAhora, useCatalogo } from '../hooks.js';
import { Boton, Campo, Girador, Hoja, Icono, Vacio, Aviso, useAvisos } from '../ui/index.jsx';
import { aHora, fechaCorta, sumarDias } from '../../../compartido/fechas.js';

function Login({ negocio }) {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [recupero, setRecupero] = useState(null);

  const entrar = async (e) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await datos.ingresar(email.trim(), clave);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const recuperar = async () => {
    if (!email.trim()) {
      setError('Escribí tu email y tocá de nuevo "Olvidé mi clave"');
      return;
    }
    try {
      await datos.recuperarClave(email.trim());
      setRecupero(`Te mandamos un mail a ${email.trim()} para elegir una clave nueva.`);
      setError(null);
    } catch (err) {
      setError(mensajeDeError(err));
    }
  };

  return (
    <main className="login">
      <form className="login-tarjeta" onSubmit={entrar} noValidate>
        <span className="logo logo-g" dangerouslySetInnerHTML={{ __html: negocio.logoSvg ?? '' }} />
        <div className="login-titulos">
          <h1 className="t-titular">{negocio.nombre}</h1>
          <p className="t-cuerpo apagado">Panel del negocio</p>
        </div>
        {datos.modo === 'demo' && <Aviso tono="info">Es una demo: entrá con cualquier email y clave.</Aviso>}
        <Campo etiqueta="Email" type="email" autoComplete="email" icono="mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Campo etiqueta="Clave" type="password" autoComplete="current-password" icono="lock" value={clave} onChange={(e) => setClave(e.target.value)} />
        {error && <Aviso tono="error">{error}</Aviso>}
        {recupero && <Aviso tono="ok">{recupero}</Aviso>}
        <Boton type="submit" tam="g" className="boton-ancho" cargando={enviando}>
          Entrar
        </Boton>
        <Boton variante="plano" onClick={recuperar}>
          Olvidé mi clave
        </Boton>
      </form>
    </main>
  );
}

function useSecciones(voc) {
  return useMemo(
    () => [
      { ruta: '', texto: 'Agenda', icono: 'calendar_month', principal: true },
      { ruta: 'clientes', texto: voc.clientes, icono: 'group', principal: true },
      { ruta: 'mensajes', texto: 'Mensajes', icono: 'chat', principal: true },
      { ruta: 'equipo', texto: 'Equipo', icono: 'person' },
      { ruta: 'servicios', texto: voc.servicios, icono: voc.icono },
      { ruta: 'horarios', texto: 'Horarios', icono: 'schedule' },
      { ruta: 'bloqueos', texto: 'Bloqueos', icono: 'event_busy' },
      { ruta: 'whatsapp', texto: 'WhatsApp', icono: 'qr_code_2' }
    ],
    [voc]
  );
}

function Destino({ s, base, insignia, alNavegar }) {
  return (
    <NavLink to={s.ruta ? `${base}/${s.ruta}` : base} end className="destino" onClick={alNavegar}>
      {({ isActive }) => (
        <>
          <span className="destino-indicador">
            <Icono n={s.icono} lleno={isActive} tam={24} />
            {insignia > 0 && <span className="destino-insignia numeros">{insignia > 99 ? '99+' : insignia}</span>}
          </span>
          <span className="destino-texto">{s.texto}</span>
        </>
      )}
    </NavLink>
  );
}

export default function Panel() {
  const negocio = useOutletContext();
  const [usuario, setUsuario] = useState(undefined);
  useEffect(() => datos.sesion(setUsuario), []);

  if (usuario === undefined) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
  if (!usuario) return <Login negocio={negocio} />;
  if (usuario.negocioId !== negocio.id && usuario.negocioId !== '*') {
    return (
      <main className="pantalla-centro">
        <Vacio icono="lock" titulo="Tu usuario no tiene acceso a este negocio" accion={<Boton variante="tonal" onClick={datos.salir}>Salir</Boton>}>
          Entraste como {usuario.email}. Pedile al dueño que te dé acceso.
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
  const avisar = useAvisos();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [mas, setMas] = useState(false);
  const [proximos, setProximos] = useState([]);
  const [mensajes, setMensajes] = useState([]);
  const conocidos = useRef(null);
  const desde = sumarDias(ahora.fecha, -1);
  const hasta = sumarDias(ahora.fecha, 90);

  useEffect(() => datos.escucharTurnos(negocio.id, desde, hasta, setProximos), [negocio.id, desde, hasta]);
  useEffect(() => datos.escucharMensajes(negocio.id, setMensajes), [negocio.id]);

  useEffect(() => {
    if (conocidos.current === null) {
      if (proximos.length) conocidos.current = new Set(proximos.map((t) => t.id));
      return;
    }
    const nuevos = proximos.filter((t) => !conocidos.current.has(t.id) && !t.visto && t.origen === 'web');
    proximos.forEach((t) => conocidos.current.add(t.id));
    nuevos.forEach((t) =>
      avisar(`Nuevo turno: ${t.cliente.nombre.split(' ')[0]} · ${fechaCorta(t.fecha)} ${aHora(t.hora)}`, {
        icono: 'event_available',
        duracion: 7000,
        accion: { texto: 'Ver', hacer: () => navegar(`${base}?fecha=${t.fecha}&turno=${t.id}`) }
      })
    );
  }, [proximos, avisar, navegar, base]);

  const nuevos = proximos.filter((t) => !t.visto && t.estado !== 'cancelado').length;
  const fallidos = mensajes.filter((m) => m.estado === 'fallido').length;
  const insignias = { '': nuevos, mensajes: fallidos };
  const actual = secciones.find((s) => (s.ruta ? ubicacion.pathname.endsWith(`/${s.ruta}`) : ubicacion.pathname.replace(/\/$/, '') === base));
  const enMas = actual && !actual.principal;

  return (
    <div className="panel">
      <nav className="riel" aria-label="Secciones">
        <div className="riel-marca">
          <span className="logo" dangerouslySetInnerHTML={{ __html: negocio.logoSvg ?? '' }} />
          <span className="t-titulo riel-nombre">{negocio.nombre}</span>
        </div>
        <div className="riel-destinos">
          {secciones.map((s) => (
            <Destino key={s.ruta} s={s} base={base} insignia={insignias[s.ruta]} />
          ))}
        </div>
        <div className="riel-pie">
          <a className="destino" href={`${import.meta.env.VITE_DEMO ? '#' : ''}/${negocio.id}`} target={import.meta.env.VITE_DEMO ? undefined : '_blank'} rel="noreferrer">
            <span className="destino-indicador">
              <Icono n="open_in_new" tam={22} />
            </span>
            <span className="destino-texto">Página de reservas</span>
          </a>
          <button type="button" className="destino" onClick={datos.salir}>
            <span className="destino-indicador">
              <Icono n="logout" tam={22} />
            </span>
            <span className="destino-texto">Salir</span>
          </button>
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
          <Outlet context={{ negocio, usuario, catalogo, proximos, mensajes, ahora, base }} />
        )}
      </div>

      <nav className="barra-nav" aria-label="Secciones">
        {secciones
          .filter((s) => s.principal)
          .map((s) => (
            <Destino key={s.ruta} s={s} base={base} insignia={insignias[s.ruta]} />
          ))}
        <button type="button" className={`destino ${enMas ? 'active' : ''}`} onClick={() => setMas(true)} aria-current={enMas ? 'page' : undefined}>
          <span className="destino-indicador">
            <Icono n={enMas ? actual.icono : 'apps'} lleno={enMas} tam={24} />
          </span>
          <span className="destino-texto">{enMas ? actual.texto : 'Más'}</span>
        </button>
      </nav>

      <Hoja abierta={mas} alCerrar={() => setMas(false)} titulo={negocio.nombre} subtitulo={usuario.email}>
        <div className="mas-grilla">
          {secciones
            .filter((s) => !s.principal)
            .map((s) => (
              <NavLink key={s.ruta} to={`${base}/${s.ruta}`} className="mas-item" onClick={() => setMas(false)}>
                <span className="mas-icono">
                  <Icono n={s.icono} tam={24} />
                </span>
                <span>{s.texto}</span>
              </NavLink>
            ))}
          <a className="mas-item" href={`${import.meta.env.VITE_DEMO ? '#' : ''}/${negocio.id}`} target={import.meta.env.VITE_DEMO ? undefined : '_blank'} rel="noreferrer">
            <span className="mas-icono">
              <Icono n="open_in_new" tam={24} />
            </span>
            <span>Página de reservas</span>
          </a>
          <button type="button" className="mas-item" onClick={datos.salir}>
            <span className="mas-icono">
              <Icono n="logout" tam={24} />
            </span>
            <span>Salir</span>
          </button>
        </div>
      </Hoja>
    </div>
  );
}
