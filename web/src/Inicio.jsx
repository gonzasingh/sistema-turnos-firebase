import { useLayoutEffect } from 'react';
import { Link } from 'react-router-dom';
import { negocios } from './negocios.js';
import { aplicarTema, variablesDeTema } from './tema.js';
import { Icono } from './ui/index.jsx';
import { datos } from './datos/index.js';

export default function Inicio() {
  useLayoutEffect(() => aplicarTema({ marca: '#4F5B93', tema: 'claro' }), []);
  const lista = Object.values(negocios);
  return (
    <main className="inicio">
      <header className="inicio-cabecera">
        <h1 className="t-titular">Turnos</h1>
        <p className="t-cuerpo apagado">
          {datos.modo === 'demo'
            ? 'Versión de prueba con datos de ejemplo. Elegí un negocio para sacar un turno o entrar a su panel.'
            : 'Elegí el negocio.'}
        </p>
      </header>
      <ul className="inicio-lista">
        {lista.map((n) => {
          const { vars } = variablesDeTema(n.colores);
          return (
            <li key={n.id} className="inicio-negocio" style={vars}>
              <div className="inicio-marca">
                <span className="logo" dangerouslySetInnerHTML={{ __html: n.logoSvg ?? '' }} />
                <div>
                  <p className="t-titulo-g">{n.nombre}</p>
                  <p className="t-chico apagado">
                    {n.voc.personas} · WhatsApp {n.whatsapp?.via === 'web' ? 'Web' : 'oficial'} · tema {n.colores?.tema}
                  </p>
                </div>
              </div>
              <div className="inicio-acciones">
                <Link className="boton boton-lleno" to={`/${n.id}`}>
                  <Icono n="event_available" tam={20} />
                  <span>Reservar</span>
                </Link>
                {datos.modo === 'demo' && (
                  <Link className="boton boton-tonal" to={`/${n.id}/panel`}>
                    <Icono n="view_day" tam={20} />
                    <span>Panel</span>
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
