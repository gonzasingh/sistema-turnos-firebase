import { Suspense, lazy, useLayoutEffect } from 'react';
import { BrowserRouter, HashRouter, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { buscarNegocio } from './negocios.js';
import { aplicarIcono, aplicarTema } from './tema.js';
import { Girador } from './ui/index.jsx';
import Inicio from './Inicio.jsx';
import NoEncontrado from './NoEncontrado.jsx';
import Reservar from './reservas/Reservar.jsx';
import MiTurno from './reservas/MiTurno.jsx';

const Panel = lazy(() => import('./panel/Panel.jsx'));
const Agenda = lazy(() => import('./panel/Agenda.jsx'));
const Clientes = lazy(() => import('./panel/Clientes.jsx'));
const Equipo = lazy(() => import('./panel/Equipo.jsx'));
const Servicios = lazy(() => import('./panel/Servicios.jsx'));
const Horarios = lazy(() => import('./panel/Horarios.jsx'));
const Bloqueos = lazy(() => import('./panel/Bloqueos.jsx'));
const Mensajes = lazy(() => import('./panel/Mensajes.jsx'));
const WhatsApp = lazy(() => import('./panel/WhatsApp.jsx'));

const Router = import.meta.env.VITE_DEMO ? HashRouter : BrowserRouter;

function ConNegocio() {
  const { negocioId } = useParams();
  const negocio = buscarNegocio(negocioId);
  useLayoutEffect(() => {
    if (!negocio) return;
    aplicarTema(negocio.colores);
    aplicarIcono(negocio);
    document.title = negocio.nombre;
  }, [negocio]);
  if (!negocio) return <NoEncontrado />;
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
  const inicio = buscarNegocio(import.meta.env.VITE_NEGOCIO_INICIO);
  return (
    <Router>
      <Suspense fallback={<Cargando />}>
        <Routes>
          <Route path="/" element={inicio ? <Navigate to={`/${inicio.id}`} replace /> : <Inicio />} />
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
            </Route>
          </Route>
          <Route path="*" element={<NoEncontrado />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
