import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Icono, Segmentado, Vacio } from '../ui/index.jsx';
import { pesos, pesosCorto, plural, porciento } from '../formato.js';
import { linkPublico } from '../ejemplo.js';
import { Encabezado, Tarjeta } from './comun.jsx';
import { Barras, Columnas } from './Graficos.jsx';
import { SoloPro } from './Plan.jsx';
import { permite } from '../../../compartido/planes.js';
import { fechaCorta, fechaLarga, sumarDias } from '../../../compartido/fechas.js';
import { diasSinVenir, reporte } from '../../../compartido/reportes.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

function Cambio({ ahora, antes, mejorSiBaja = false, dias }) {
  if (!antes) return <span className="t-chico apagado">Sin datos del período anterior</span>;
  const cambio = (ahora - antes) / antes;
  if (Math.abs(cambio) < 0.01) return <span className="t-chico apagado">Igual que los {dias} días anteriores</span>;
  const sube = cambio > 0;
  return (
    <span className={`cambio ${sube !== mejorSiBaja ? 'cambio-bueno' : 'cambio-malo'}`}>
      <Icono n={sube ? 'trending_up' : 'trending_down'} tam={18} />
      <span className="numeros">
        {sube ? '+' : '−'}
        {porciento(Math.abs(cambio))}
      </span>
      <span className="apagado">contra los {dias} días anteriores</span>
    </span>
  );
}

// Con 90 días se agrupa por semana para que las columnas se lean.
function agrupar(dias, cada, campo) {
  if (cada === 1) return dias.map((d) => ({ clave: d.fecha, etiqueta: fechaLarga(d.fecha), corta: fechaCorta(d.fecha).slice(4), valor: d[campo], detalle: plural(d.turnos, 'turno', 'turnos') }));
  const grupos = [];
  for (let i = 0; i < dias.length; i += cada) {
    const tramo = dias.slice(i, i + cada);
    grupos.push({
      clave: tramo[0].fecha,
      etiqueta: `${fechaCorta(tramo[0].fecha)} al ${fechaCorta(tramo.at(-1).fecha)}`,
      corta: fechaCorta(tramo[0].fecha).slice(4),
      valor: tramo.reduce((a, d) => a + d[campo], 0),
      detalle: plural(tramo.reduce((a, d) => a + d.turnos, 0), 'turno', 'turnos')
    });
  }
  return grupos;
}

export default function Reportes() {
  const { negocio } = useOutletContext();
  if (permite(negocio, 'reportes')) return <ReportesCompletos />;
  return (
    <div className="pagina">
      <Encabezado titulo="Reportes" detalle="Cómo viene tu negocio" />
      <SoloPro negocio={negocio} icono="bar_chart" titulo="Reportes de 7, 30 y 90 días">
        Cuánto facturaste comparado con el período anterior, qué servicios rinden más, las horas pico, quién falta seguido y qué clientes dejaron de venir.
      </SoloPro>
    </div>
  );
}

function ReportesCompletos() {
  const { negocio, catalogo, ahora, proximos } = useOutletContext();
  const [dias, setDias] = useState(30);
  const [turnos, setTurnos] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [error, setError] = useState(null);
  const hasta = ahora.fecha;
  const desde = sumarDias(hasta, 1 - dias);
  const desdeAntes = sumarDias(desde, -dias);

  useEffect(() => datos.escucharTurnos(negocio.id, desdeAntes, hasta, setTurnos, (e) => setError(mensajeDeError(e))), [negocio.id, desdeAntes, hasta]);
  useEffect(() => datos.escucharClientes(negocio.id, setClientes, () => {}), [negocio.id]);

  const zona = negocio.zonaHoraria;
  const todos = useMemo(() => [...(turnos ?? []), ...proximos.filter((t) => t.fecha > hasta)], [turnos, proximos, hasta]);
  const actual = useMemo(() => reporte(todos, { ...catalogo, desde, hasta, zona }), [todos, catalogo, desde, hasta, zona]);
  const previo = useMemo(() => reporte(todos, { ...catalogo, desde: desdeAntes, hasta: sumarDias(desde, -1), zona }), [todos, catalogo, desdeAntes, desde, zona]);
  const conPlata = actual.ingresos > 0;
  const campo = conPlata ? 'ingresos' : 'turnos';
  const ausencias = actual.terminados ? actual.ausentes / actual.terminados : 0;
  const perdidos = clientes
    .map((c) => ({ ...c, dias: diasSinVenir(c, hasta) }))
    .filter((c) => c.dias >= 30 && c.turnos > (c.cancelados ?? 0))
    .sort((a, b) => b.turnos - a.turnos || a.dias - b.dias)
    .slice(0, 8);
  const pico = [...actual.horas].sort((a, b) => b.cantidad - a.cantidad)[0];

  return (
    <div className="pagina">
      <Encabezado titulo="Reportes" detalle="Cómo viene tu negocio" />
      <div className="barra-periodo">
        <Segmentado
          etiqueta="Período"
          valor={dias}
          alCambiar={setDias}
          opciones={[
            { valor: 7, texto: '7 días' },
            { valor: 30, texto: '30 días' },
            { valor: 90, texto: '90 días' }
          ]}
        />
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}

      {turnos && actual.turnos === 0 && !conPlata ? (
        <Vacio icono="bar_chart" titulo="Todavía no hay turnos en este período">
          Cuando atiendas los primeros, acá vas a ver ingresos, horarios más pedidos y quién tiene la agenda llena.
        </Vacio>
      ) : (
        <>
          <Tarjeta className="tarjeta-principal">
            <div className="reporte-cabeza">
              <div>
                <p className="t-titulo">{conPlata ? 'Ingresos' : 'Turnos'}</p>
                <p className="cifra-enorme">{conPlata ? pesos(actual.ingresos) : actual.turnos}</p>
                <Cambio ahora={actual[campo]} antes={previo[campo]} dias={dias} />
              </div>
              <dl className="reporte-datos">
                <div>
                  <dt>Turnos</dt>
                  <dd>{actual.turnos}</dd>
                </div>
                <div>
                  <dt>Ocupación</dt>
                  <dd>{porciento(actual.ocupacion)}</dd>
                </div>
                <div>
                  <dt>No vinieron</dt>
                  <dd>{porciento(ausencias)}</dd>
                </div>
                <div>
                  <dt>Cancelados</dt>
                  <dd>{actual.cancelados}</dd>
                </div>
              </dl>
            </div>
            <Columnas titulo={conPlata ? 'Ingresos por fecha' : 'Turnos por fecha'} datos={agrupar(actual.dias, dias === 90 ? 7 : 1, campo)} formato={conPlata ? pesosCorto : (n) => (Number.isInteger(n) ? String(n) : '')} alto={200} />
          </Tarjeta>

          <div className="mitades">
            <Tarjeta titulo={`${negocio.voc.servicios} más pedidos`}>
              <Barras datos={actual.servicios.slice(0, 6).map((s) => ({ clave: s.id, nombre: s.nombre, valor: s.turnos, detalle: s.ingresos ? pesos(s.ingresos) : null }))} formato={(n) => plural(n, 'turno', 'turnos')} />
            </Tarjeta>
            <Tarjeta titulo="Por persona">
              <Barras datos={actual.personas.map((p) => ({ clave: p.id, nombre: p.nombre, valor: p.turnos, detalle: p.ingresos ? pesos(p.ingresos) : null }))} formato={(n) => plural(n, 'turno', 'turnos')} />
            </Tarjeta>
            <Tarjeta titulo="Horas más pedidas" accion={pico && <span className="t-chico apagado numeros">Pico a las {pico.hora} h</span>}>
              <Columnas titulo="Turnos según la hora" datos={actual.horas.map((h) => ({ clave: h.hora, etiqueta: `${h.hora} a ${h.hora + 1} h`, corta: `${h.hora}`, valor: h.cantidad }))} destacada={pico?.hora} formato={(n) => (Number.isInteger(n) ? String(n) : '')} alto={140} />
            </Tarjeta>
            <Tarjeta titulo={`${negocio.voc.clientes} que no vuelven`}>
              {perdidos.length === 0 ? (
                <p className="t-cuerpo apagado">Nadie lleva más de 30 días sin venir.</p>
              ) : (
                <ul className="enlaces-lista">
                  {perdidos.map((c) => (
                    <li key={c.telefono} className="fila-cobrar">
                      <span className="fila-texto">
                        <span className="t-titulo">{c.nombre}</span>
                        <span className="t-chico apagado numeros">
                          Hace {c.dias} días · {plural(c.turnos, 'turno', 'turnos')}
                        </span>
                      </span>
                      <Boton
                        como="a"
                        variante="tonal"
                        tam="c"
                        icono="chat"
                        href={linkWhatsApp(c.telefono, `Hola ${c.nombre.split(' ')[0]}, hace un tiempo que no te vemos en ${negocio.nombre}. Si querés volver, sacá tu turno acá: ${linkPublico(negocio.id)}`)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Escribir
                      </Boton>
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          </div>
          <p className="t-chico apagado">Los ingresos suman lo cobrado en Caja y el precio de los turnos marcados como atendidos. Las señas y los pagos por adelantado cuentan el día que entraron.</p>
        </>
      )}
    </div>
  );
}
