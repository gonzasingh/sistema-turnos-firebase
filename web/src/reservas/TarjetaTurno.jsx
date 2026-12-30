import { Icono } from '../ui/index.jsx';
import { NOMBRES_DIA, NOMBRES_MES, aHora, diaSemana, duracionTexto } from '../../../compartido/fechas.js';
import { linkAlMapa, pesos } from '../formato.js';

function lineaDePago(a) {
  if (a.estado === 'devuelto' || a.estado === 'devolviendo') return `${a.tipo === 'total' ? 'Te devolvemos lo que pagaste' : 'Te devolvemos la seña'} (${pesos(a.monto)})`;
  return a.tipo === 'total' ? `Pagado con Mercado Pago (${pesos(a.monto)})` : `Seña pagada: ${pesos(a.monto)}`;
}

export default function TarjetaTurno({ negocio, turno, tachado = false }) {
  const [, m, d] = turno.fecha.split('-').map(Number);
  return (
    <article className={`tarjeta-turno ${tachado ? 'tachado' : ''}`}>
      <div className="tarjeta-turno-fecha">
        <span className="t-etiqueta">{NOMBRES_DIA[diaSemana(turno.fecha)]}</span>
        <span className="tarjeta-turno-dia numeros">{d}</span>
        <span className="t-etiqueta">{NOMBRES_MES[m - 1]}</span>
      </div>
      <div className="tarjeta-turno-detalle">
        <p className="tarjeta-turno-hora numeros">{aHora(turno.hora)}</p>
        <p className="t-titulo">{turno.servicioNombre}</p>
        <p className="t-cuerpo tarjeta-turno-meta">
          <Icono n="person" tam={18} /> {turno.personaNombre}
        </p>
        {turno.mostrarDuracion !== false && (
          <p className="t-cuerpo tarjeta-turno-meta">
            <Icono n="timer" tam={18} /> {duracionTexto(turno.duracion)} aprox.
          </p>
        )}
        {turno.adelanto && (
          <p className="t-cuerpo tarjeta-turno-meta">
            <Icono n="verified" tam={18} /> {lineaDePago(turno.adelanto)}
          </p>
        )}
        {negocio.direccion && (
          <p className="t-cuerpo tarjeta-turno-meta">
            <Icono n="location_on" tam={18} />
            {tachado ? (
              negocio.direccion
            ) : (
              <a className="tarjeta-turno-mapa" {...linkAlMapa(negocio.direccion)}>
                {negocio.direccion}
                <span className="solo-lector"> (abre Google Maps)</span>
              </a>
            )}
          </p>
        )}
      </div>
    </article>
  );
}
