import { useEffect, useState } from 'react';
import { datos } from '../datos/index.js';
import { Aviso, Boton, BotonIcono } from '../ui/index.jsx';
import { pesos } from '../formato.js';
import Cobrar from './Cobrar.jsx';
import { diasQueFaltan, linkRecordar, useAcciones } from './acciones.js';
import { ESTADOS, textoMedio } from './comun.jsx';
import { empezo, falta, pagado } from '../../../compartido/cobros.js';
import { aHora, ahoraEn } from '../../../compartido/fechas.js';
import { permite } from '../../../compartido/planes.js';
import { linkWhatsApp, telefonoLegible } from '../../../compartido/telefono.js';

function situacion(turno, conCaja) {
  const { texto } = ESTADOS[turno.estado] ?? ESTADOS.confirmado;
  if (turno.pago) return turno.estado === 'completado' ? `Cobrado ${textoMedio(turno.pago.medio)}` : `${texto}, pagado`;
  if (turno.estado === 'completado' && conCaja && falta(turno)) return 'Asistió, falta cobrar';
  return texto;
}

function FichaTurno({ turno, negocio, alActuar, alVerTodo }) {
  const { ocupado, error, setError, estado, quitarCobro } = useAcciones(negocio, turno);
  const [cobrando, setCobrando] = useState(null);
  const conCaja = permite(negocio, 'caja');
  const confirmado = turno.estado === 'confirmado';
  const yaEmpezo = empezo(turno, ahoraEn(negocio.zonaHoraria));
  const recuerda = confirmado && !yaEmpezo && turno.token && diasQueFaltan(negocio, turno) >= 0;
  const monto = turno.pago ? pagado(turno) : turno.precio;

  useEffect(() => setError(null), [turno.id]);

  const con = (hacer) => () => {
    alActuar();
    hacer();
  };

  return (
    <section className="ficha-turno vidrio" aria-label="Turno elegido">
      <header>
        <h2>{turno.cliente.nombre}</h2>
        {!turno.visto && turno.estado !== 'cancelado' && <span className="insignia insignia-nuevo">Nuevo</span>}
        <BotonIcono icono="more_horiz" etiqueta="Ver todo el turno" onClick={con(alVerTodo)} />
        <p>
          {turno.servicioNombre} con {turno.personaNombre}
        </p>
      </header>
      <dl className="numeros">
        <div>
          <dt>Horario</dt>
          <dd>
            {aHora(turno.hora)} a {aHora(turno.hora + turno.duracion)}
          </dd>
        </div>
        {monto ? (
          <div>
            <dt>Precio</dt>
            <dd>{pesos(monto)}</dd>
          </div>
        ) : null}
        {turno.sena && !turno.pago && (
          <div>
            <dt>Seña</dt>
            <dd>
              {pesos(turno.sena.monto)}
              {falta(turno) > 0 && `, faltan ${pesos(falta(turno))}`}
            </dd>
          </div>
        )}
        <div>
          <dt>WhatsApp</dt>
          <dd>
            <a href={linkWhatsApp(turno.clienteId)} target="_blank" rel="noreferrer">
              {telefonoLegible(turno.clienteId)}
            </a>
          </dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>{situacion(turno, conCaja)}</dd>
        </div>
      </dl>
      {error && <Aviso tono="error">{error}</Aviso>}
      <div className="ficha-acciones">
        {conCaja && !turno.pago && ['confirmado', 'completado'].includes(turno.estado) && (
          <Boton disabled={ocupado} onClick={con(() => setCobrando(turno))}>
            Cobrar {falta(turno) ? pesos(falta(turno)) : ''}
          </Boton>
        )}
        {confirmado && yaEmpezo && (
          <>
            <Boton variante={conCaja && !turno.pago ? 'tonal' : 'lleno'} disabled={ocupado} onClick={con(() => estado('completado', 'Marcado como asistió'))}>
              Asistió
            </Boton>
            <Boton variante="tonal" disabled={ocupado} onClick={con(() => estado('ausente', 'Marcado como que no vino'))}>
              No vino
            </Boton>
          </>
        )}
        {recuerda && (
          <Boton
            como="a"
            variante="tonal"
            icono="chat"
            href={linkRecordar(negocio, turno)}
            target="_blank"
            rel="noreferrer"
            onClick={con(() => !turno.recordado && datos.marcarRecordado(negocio.id, turno.id).catch(() => {}))}
          >
            {turno.recordado ? 'Avisado' : 'Avisar'}
          </Boton>
        )}
        {turno.pago && (
          <Boton variante="tonal" icono="undo" disabled={ocupado} onClick={con(() => quitarCobro('pago'))}>
            Quitar cobro
          </Boton>
        )}
        {turno.estado === 'ausente' && (
          <Boton variante="tonal" icono="undo" disabled={ocupado} onClick={con(() => estado('confirmado', 'Volvió a confirmado'))}>
            Volver a confirmado
          </Boton>
        )}
      </div>
      <Cobrar turno={cobrando} negocio={negocio} alCerrar={() => setCobrando(null)} />
    </section>
  );
}

function CobradoDelDia({ turnos, equipo }) {
  const vigentes = turnos.filter((t) => t.estado === 'confirmado' || t.estado === 'completado');
  const cobrado = (lista) => lista.reduce((n, t) => n + pagado(t), 0);
  const total = (lista) => lista.reduce((n, t) => n + pagado(t) + falta(t), 0);
  const personas = equipo.map((p) => ({ ...p, turnos: vigentes.filter((t) => t.personaId === p.id) })).filter((p) => total(p.turnos) > 0);

  return (
    <section className="cobrado-dia cielo" aria-label="Cobrado del día">
      <div>
        <p>Cobrado del día</p>
        <strong className="numeros">{pesos(cobrado(vigentes))}</strong>
      </div>
      {personas.length > 1 && (
        <ul className="numeros">
          {personas.map((p) => (
            <li key={p.id} style={{ '--parte': `${Math.round((cobrado(p.turnos) / total(p.turnos)) * 100)}%` }}>
              <b>{p.nombre}</b>
              <span>
                {pesos(cobrado(p.turnos))} de {pesos(total(p.turnos))}
              </span>
              <i aria-hidden="true" />
            </li>
          ))}
        </ul>
      )}
      <dl className="numeros">
        <div>
          <dt>Turnos</dt>
          <dd>{vigentes.length}</dd>
        </div>
        <div>
          <dt>Falta cobrar</dt>
          <dd>{pesos(total(vigentes) - cobrado(vigentes))}</dd>
        </div>
      </dl>
    </section>
  );
}

export default function CostadoDia({ turno, turnos, equipo, negocio, alElegir, alVerTodo }) {
  return (
    <aside className="costado-dia">
      {turno ? (
        <FichaTurno turno={turno} negocio={negocio} alActuar={() => alElegir(turno)} alVerTodo={alVerTodo} />
      ) : (
        <section className="ficha-turno vidrio">
          <header>
            <h2>No hay turnos</h2>
            <p>Tocá un horario libre para cargar uno.</p>
          </header>
        </section>
      )}
      {permite(negocio, 'caja') && <CobradoDelDia turnos={turnos} equipo={equipo} />}
    </aside>
  );
}
