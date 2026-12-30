import { useState } from 'react';
import { pesos } from '../formato.js';
import { LADO_QR, QR } from './qr.js';

const TINTAS = [
  ['Azul', '#1d5fe0'],
  ['Negro', '#17181c'],
  ['Verde', '#147a4b'],
  ['Bordó', '#a01f4b']
];

const CAJA = [
  ['Efectivo', 84000],
  ['Transferencia', 62000],
  ['Mercado Pago', 71000],
  ['Tarjeta', 26000],
  ['Gastos', -18500]
];

function Lista({ titulo, items, pro = [] }) {
  return (
    <div className="pieza-texto">
      <h3>{titulo}</h3>
      <ul>
        {items.map((x) => (
          <li key={x}>
            {x}
            {pro.includes(x) && <span className="insignia insignia-pro con-margen">Pro</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Incluye() {
  const [tinta, setTinta] = useState(TINTAS[0][1]);
  const [plazo, setPlazo] = useState(4);

  return (
    <section className="incluye" id="incluye">
      <div className="incluye-cabeza">
        <h2 className="titulo-seccion">Todo lo que trae tu turnero</h2>
        <p className="texto-suave">Lo cambiás vos desde el panel, en el celular o en la compu.</p>
      </div>

      <div className="incluye-piezas">
        <article className="pieza pieza-pagina cielo">
          <Lista titulo="Tu página de reservas" items={['Link propio y cartel con QR para imprimir', 'Logo, portada y colores de tu marca', 'Foto, precio y duración de cada servicio', 'Muestra si estás abierto y cómo llegar']} />
          <div className="tintas vidrio" role="group" aria-label="Color de la marca">
            {TINTAS.map(([nombre, color]) => (
              <button key={color} type="button" aria-label={nombre} aria-pressed={color === tinta} style={{ '--tinta': color }} onClick={() => setTinta(color)} />
            ))}
          </div>
          <div className="cartel" style={{ color: tinta }}>
            <strong>Estudio Cometa</strong>
            <p>Escaneá y sacá tu turno</p>
            <svg viewBox={`0 0 ${LADO_QR} ${LADO_QR}`} role="img" aria-label="Código QR que abre una página de reservas de ejemplo" shapeRendering="crispEdges">
              <path d={QR} fill="currentColor" />
            </svg>
          </div>
        </article>

        <article className="pieza pieza-turnos">
          <Lista titulo="Turnos que se manejan solos" items={['Reservan a cualquier hora, sin instalar nada', 'Cambian o cancelan hasta el plazo que pongas', 'Cada persona con su horario y sus servicios', 'Feriados, vacaciones y horas bloqueadas']} />
          <div className="plazo">
            <output className="numeros" htmlFor="plazo">
              {plazo}
              <small>h antes</small>
            </output>
            <input
              id="plazo"
              className="perilla"
              type="range"
              min="1"
              max="48"
              value={plazo}
              aria-label="Plazo para cambiar o cancelar"
              aria-valuetext={`${plazo} horas antes`}
              style={{ '--lleno': `${((plazo - 1) / 47) * 100}%` }}
              onChange={(e) => setPlazo(Number(e.target.value))}
            />
          </div>
        </article>

        <article className="pieza pieza-clientes">
          <Lista titulo="Tus clientes, en orden" items={['Historial, notas y cuánto gastó cada uno', 'Quién falta seguido y quién no volvió', 'Escribirles por WhatsApp con un toque', 'Lista completa para descargar']} />
          <div className="fichas">
            <div className="ficha" />
            <div className="ficha" />
            <div className="ficha">
              <strong>Marina Paz</strong>
              <dl className="numeros">
                <div>
                  <dt>Visitas</dt>
                  <dd>8</dd>
                </div>
                <div>
                  <dt>Gastó</dt>
                  <dd>{pesos(268000)}</dd>
                </div>
                <div>
                  <dt>Última vez</dt>
                  <dd>12 de febrero</dd>
                </div>
              </dl>
            </div>
          </div>
        </article>

        <article className="pieza pieza-cuentas">
          <Lista
            titulo="Las cuentas claras"
            items={['Efectivo, transferencia, Mercado Pago y tarjeta', 'Gastos y otros ingresos', 'Comisión por profesional', 'Reportes de 7, 30 y 90 días']}
            pro={['Comisión por profesional', 'Reportes de 7, 30 y 90 días']}
          />
          <div className="ticket">
            <strong>Caja del miércoles</strong>
            <dl className="numeros">
              {CAJA.map(([nombre, monto]) => (
                <div key={nombre}>
                  <dt>{nombre}</dt>
                  <dd>{pesos(monto)}</dd>
                </div>
              ))}
              <div className="ticket-total">
                <dt>Quedan en caja</dt>
                <dd>{pesos(CAJA.reduce((total, [, monto]) => total + monto, 0))}</dd>
              </div>
            </dl>
          </div>
        </article>
      </div>
    </section>
  );
}
