import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { BrowserRouter, HashRouter, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { datos } from './datos/index.js';
import { mensajeDeError } from './datos/errores.js';
import { componerNegocio } from './negocio.js';
import { aplicarIcono, aplicarTema } from './tema.js';
import { Girador, Vacio } from './ui/index.jsx';
import NoEncontrado from './NoEncontrado.jsx';
import Reservar from './reservas/Reservar.jsx';
import MiTurno from './reservas/MiTurno.jsx';

const Admin = lazy(() => import('./admin/Admin.jsx'));
const Panel = lazy(() => import('./panel/Panel.jsx'));
const Agenda = lazy(() => import('./panel/Agenda.jsx'));
const Clientes = lazy(() => import('./panel/Clientes.jsx'));
const Equipo = lazy(() => import('./panel/Equipo.jsx'));
const Servicios = lazy(() => import('./panel/Servicios.jsx'));
const Horarios = lazy(() => import('./panel/Horarios.jsx'));
const Bloqueos = lazy(() => import('./panel/Bloqueos.jsx'));
const Mensajes = lazy(() => import('./panel/Mensajes.jsx'));
const WhatsApp = lazy(() => import('./panel/WhatsApp.jsx'));
const Negocio = lazy(() => import('./panel/Negocio.jsx'));

const Router = import.meta.env.VITE_DEMO ? HashRouter : BrowserRouter;

function ConNegocio() {
  const { negocioId } = useParams();
  const enPanel = useLocation().pathname.startsWith(`/${negocioId}/panel`);
  const [estado, setEstado] = useState({ id: null });

  useEffect(
    () =>
      datos.escucharNegocio(
        negocioId,
        (ficha) => setEstado({ id: negocioId, ficha }),
        (e) => setEstado({ id: negocioId, error: mensajeDeError(e) })
      ),
    [negocioId]
  );

  const negocio = useMemo(() => (estado.ficha && estado.id === negocioId ? componerNegocio(estado.ficha) : null), [estado, negocioId]);

  useLayoutEffect(() => {
    if (!negocio) return;
    aplicarTema(negocio.colores);
    aplicarIcono(negocio);
    document.title = negocio.nombre;
  }, [negocio]);

  if (estado.id !== negocioId) return <Cargando />;
  if (estado.error) {
    return (
      <main className="pantalla-centro">
        <Vacio icono="error" titulo="No pudimos cargar esta página">
          {estado.error}
        </Vacio>
      </main>
    );
  }
  if (!negocio) return <NoEncontrado />;
  if (negocio.activo === false && !enPanel) {
    return (
      <main className="pantalla-centro">
        <Vacio icono="event_busy" titulo="Este turnero no está disponible">
          Comunicate con {negocio.nombre} para pedir tu turno.
        </Vacio>
      </main>
    );
  }
  return <Outlet context={negocio} key={negocio.id} />;
}

function Cargando() {
  return (
    <div className="pantalla-centro">
      <Girador tam={48} />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Suspense fallback={<Cargando />}>
        <Routes>
          {/* La página principal es del administrador y pide usuario y clave. */}
          <Route path="/" element={<Admin />} />
          <Route path="/:negocioId" element={<ConNegocio />}>
            <Route index element={<Reservar />} />
            <Route path="turno/:turnoId" element={<MiTurno />} />
            <Route path="panel" element={<Panel />}>
              <Route index element={<Agenda />} />
              <Route path="clientes" element={<Clientes />} />
              <Route path="equipo" element={<Equipo />} />
              <Route path="servicios" element={<Servicios />} />
              <Route path="horarios" element={<Horarios />} />
              <Route path="bloqueos" element={<Bloqueos />} />
              <Route path="mensajes" element={<Mensajes />} />
              <Route path="whatsapp" element={<WhatsApp />} />
              <Route path="negocio" element={<Negocio />} />
            </Route>
          </Route>
          <Route path="*" element={<NoEncontrado />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
