import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom';
import { datos } from './datos/index.js';
import { mensajeDeError } from './datos/errores.js';
import { ID_EJEMPLO, enlace } from './ejemplo.js';
import { linkAlMapa } from './formato.js';
import { hacerInstalable } from './instalar.js';
import { ModoNegocio, claveDeNegocio, useModo } from './modo.js';
import { componerNegocio } from './negocio.js';
import { aplicarIcono, aplicarTema } from './tema.js';
import { Girador, Vacio } from './ui/index.jsx';
import NoEncontrado from './NoEncontrado.jsx';

export { default as Reservar } from './reservas/Reservar.jsx';
export { default as MiTurno } from './reservas/MiTurno.jsx';

// En Vercel /<negocio>/mapa lo resuelve la API sin cargar la web; esto es para cuando la web se sirve sola.
export function IrAlMapa() {
  const negocio = useOutletContext();
  const destino = negocio.direccion?.trim() ? linkAlMapa(negocio.direccion.trim()).href : null;
  useEffect(() => {
    if (destino) window.location.replace(destino);
  }, [destino]);
  if (!destino) return <Navigate to={`/${negocio.id}`} replace />;
  return (
    <main className="pantalla-centro">
      <Vacio icono="directions" titulo={`Abriendo el mapa de ${negocio.nombre}`}>
        <a href={destino}>Si no se abre solo, tocá acá</a>
      </Vacio>
    </main>
  );
}

export default function Turnero() {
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

  const [modo, alternar, elegido] = useModo(claveDeNegocio(negocioId), negocio?.colores.tema ?? 'claro');
  const contexto = useMemo(() => ({ modo, elegido, alternar }), [modo, elegido]);

  useLayoutEffect(() => {
    if (negocio) aplicarTema({ ...negocio.colores, tema: modo });
  }, [negocio, modo]);

  useLayoutEffect(() => {
    if (!negocio) return;
    aplicarIcono(negocio);
    document.title = enPanel ? `Panel de ${negocio.nombre}` : `${negocio.nombre}: sacá tu turno`;
  }, [negocio, enPanel]);

  useLayoutEffect(() => {
    const suya = enPanel && datos.modo !== 'demo' ? `/api/app/${negocioId}` : null;
    hacerInstalable(suya && `${suya}/manifiesto.json`, suya && `${suya}/icono-192-recortable.png`);
  }, [negocioId, enPanel]);

  if (estado.id !== negocioId) {
    return (
      <div className="pantalla-centro">
        <Girador tam={48} />
      </div>
    );
  }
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
  return (
    <ModoNegocio.Provider value={contexto}>
      {negocio.id === ID_EJEMPLO && <BarraEjemplo enPanel={enPanel} />}
      <Outlet context={negocio} key={negocio.id} />
    </ModoNegocio.Provider>
  );
}

function BarraEjemplo({ enPanel }) {
  return (
    <div className="barra-ejemplo">
      <span>Estás probando un ejemplo. Tocá todo: nada se guarda.</span>
      <nav>
        <Link to={enPanel ? `/${ID_EJEMPLO}` : `/${ID_EJEMPLO}/panel`}>{enPanel ? 'Verlo como cliente' : 'Ver el panel del negocio'}</Link>
        <a href={enlace('/')}>Volver a Sa-Turno</a>
      </nav>
    </div>
  );
}
