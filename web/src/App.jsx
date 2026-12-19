import { Suspense, lazy } from 'react';
import { BrowserRouter, HashRouter, Route, Routes } from 'react-router-dom';
import { Girador } from './ui/index.jsx';

const turnero = () => import('./Turnero.jsx');
const Home = lazy(() => import('./home/Home.jsx'));
const Ingresar = lazy(() => import('./Ingresar.jsx'));
const Admin = lazy(() => import('./admin/Admin.jsx'));
const Turnero = lazy(turnero);
const Reservar = lazy(() => turnero().then((m) => ({ default: m.Reservar })));
const MiTurno = lazy(() => turnero().then((m) => ({ default: m.MiTurno })));
const IrAlMapa = lazy(() => turnero().then((m) => ({ default: m.IrAlMapa })));
const NoEncontrado = lazy(() => import('./NoEncontrado.jsx'));
const Legal = lazy(() => import('./legal/Legal.jsx'));
const Panel = lazy(() => import('./panel/Panel.jsx'));
const Inicio = lazy(() => import('./panel/Inicio.jsx'));
const Caja = lazy(() => import('./panel/Caja.jsx'));
const Reportes = lazy(() => import('./panel/Reportes.jsx'));
const Agenda = lazy(() => import('./panel/Agenda.jsx'));
const Clientes = lazy(() => import('./panel/Clientes.jsx'));
const Equipo = lazy(() => import('./panel/Equipo.jsx'));
const Servicios = lazy(() => import('./panel/Servicios.jsx'));
const Horarios = lazy(() => import('./panel/Horarios.jsx'));
const Bloqueos = lazy(() => import('./panel/Bloqueos.jsx'));
const Mensajes = lazy(() => import('./panel/Mensajes.jsx'));
const WhatsApp = lazy(() => import('./panel/WhatsApp.jsx'));
const Asistente = lazy(() => import('./panel/Asistente.jsx'));
const Chats = lazy(() => import('./panel/Chats.jsx'));
const Negocio = lazy(() => import('./panel/Negocio.jsx'));

const Router = import.meta.env.VITE_DEMO ? HashRouter : BrowserRouter;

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
          <Route path="/" element={<Home />} />
          <Route path="/ingresar" element={<Ingresar />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/terminos" element={<Legal doc="terminos" />} />
          <Route path="/privacidad" element={<Legal doc="privacidad" />} />
          <Route path="/:negocioId" element={<Turnero />}>
            <Route index element={<Reservar />} />
            <Route path="turno/:turnoId" element={<MiTurno />} />
            <Route path="mapa" element={<IrAlMapa />} />
            <Route path="panel" element={<Panel />}>
              <Route index element={<Inicio />} />
              <Route path="agenda" element={<Agenda />} />
              <Route path="clientes" element={<Clientes />} />
              <Route path="caja" element={<Caja />} />
              <Route path="reportes" element={<Reportes />} />
              <Route path="equipo" element={<Equipo />} />
              <Route path="servicios" element={<Servicios />} />
              <Route path="horarios" element={<Horarios />} />
              <Route path="bloqueos" element={<Bloqueos />} />
              <Route path="mensajes" element={<Mensajes />} />
              <Route path="whatsapp" element={<WhatsApp />} />
              <Route path="asistente" element={<Asistente />} />
              <Route path="chats" element={<Chats />} />
              <Route path="negocio" element={<Negocio />} />
            </Route>
          </Route>
          <Route path="*" element={<NoEncontrado />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
