import { useCallback, useEffect, useState } from 'react';
import { datos } from '../datos/index.js';
import { Aviso, Boton, Campo, Hoja, Icono, Interruptor, Selector, haceCuanto } from '../ui/index.jsx';
import SelectorHorario from '../reservas/SelectorHorario.jsx';
import { pesos } from '../formato.js';
import Cobrar from './Cobrar.jsx';
import { diasQueFaltan, linkRecordar, useAcciones } from './acciones.js';
import { EstadoTurno, InsigniaCobro, textoMedio } from './comun.jsx';
import { personasPara } from '../../../compartido/agenda.js';
import { cobrosDe, empezo, falta, pagado } from '../../../compartido/cobros.js';
import { aHora, ahoraEn, duracionTexto, fechaCorta, fechaLarga } from '../../../compartido/fechas.js';
import { saleAviso } from '../../../compartido/mensajes.js';
import { permite } from '../../../compartido/planes.js';
import { linkWhatsApp, telefonoLegible } from '../../../compartido/telefono.js';

const ORIGENES = { panel: 'Cargado desde el panel', web: 'Reservó desde la web', whatsapp: 'Reservó por WhatsApp con el asistente' };

function QuitarCobro({ turno, ocupado, quitar }) {
  const tipo = turno.pago ? 'pago' : 'sena';
  return (
    <Boton variante="borde" icono="undo" disabled={ocupado} onClick={() => quitar(tipo)}>
      {tipo === 'pago' ? 'Quitar cobro' : 'Quitar seña'}
    </Boton>
  );
}

function Plata({ turno, negocio, conCaja }) {
  const cobros = cobrosDe(turno, negocio.zonaHoraria);
  const total = pagado(turno) + falta(turno);
  if (!cobros.length && !turno.precio) return null;
  return (
    <div>
      <dt>
        <Icono n="payments" tam={20} />
      </dt>
      <dd>
        <span className="t-titulo">{pesos(cobros.length ? total : turno.precio)}</span>
        {cobros.map((c) => (
          <span key={c.tipo} className="apagado">
            {c.tipo === 'sena' ? `Seña de ${pesos(c.monto)}` : cobros.length > 1 ? `Cobrado ${pesos(c.monto)}` : 'Cobrado'} {textoMedio(c.medio)}
            {c.adelantado && ` el ${fechaCorta(c.fecha)}`}
          </span>
        ))}
        {cobros.length > 0 && falta(turno) > 0 && <span>Faltan {pesos(falta(turno))}</span>}
        {!cobros.length && <span className="apagado">{conCaja && falta(turno) ? 'Sin cobrar' : 'Precio del servicio'}</span>}
      </dd>
    </div>
  );
}

export default function DetalleTurno({ turno, abierta, inicial = 'detalle', negocio, catalogo, alCerrar }) {
  const voc = negocio.voc;
  const { ocupado, error, setError, accion, estado, quitarCobro } = useAcciones(negocio, turno);
  const [modo, setModo] = useState('detalle');
  const [nuevo, setNuevo] = useState(null);
  const [personaId, setPersonaId] = useState(turno?.personaId);
  const [avisarCliente, setAvisarCliente] = useState(true);
  const [devolver, setDevolver] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [cobrando, setCobrando] = useState(null);

  useEffect(() => {
    if (!turno || !abierta) return;
    setModo(inicial);
    setNuevo(null);
    setPersonaId(turno.personaId);
    setError(null);
    setMotivo('');
    setDevolver(false);
    if (!turno.visto) datos.marcarVisto(negocio.id, turno.id).catch(() => {});
  }, [turno?.id, abierta, inicial]);

  const elegir = useCallback((v) => {
    setNuevo(v);
    setError(v.perdido ? 'Ese horario se acaba de ocupar' : null);
  }, []);

  if (!turno) return null;

  const servicio = catalogo.servicios.find((s) => s.id === turno.servicioId) ?? { id: turno.servicioId, nombre: turno.servicioNombre, duracion: turno.duracion };
  const servicioDuracion = { ...servicio, duracion: turno.duracion };
  const personas = personasPara(servicio, catalogo.equipo);

  const reprogramar = async () => {
    const ok = await accion(
      () => datos.cambiarTurno({ negocioId: negocio.id, turnoId: turno.id, fecha: nuevo.fecha, hora: nuevo.hora, personaId }),
      `Turno movido al ${fechaCorta(nuevo.fecha)} ${aHora(nuevo.hora)}`
    );
    if (ok) setModo('detalle');
  };

  const avisaCancelacion = saleAviso(negocio, 'cancelacion');
  const avisaCambio = saleAviso(negocio, 'cambio');

  const cancelar = async () => {
    const ok = await accion(
      () => datos.cancelarTurno({ negocioId: negocio.id, turnoId: turno.id, motivo, avisar: avisarCliente }),
      avisarCliente && avisaCancelacion ? 'Turno cancelado. Le avisamos por WhatsApp.' : 'Turno cancelado'
    );
    if (!ok) return;
    setModo('detalle');
    if (devolver) quitarCobro(undefined, 'Devolución descontada de la caja');
  };

  const confirmado = turno.estado === 'confirmado';
  const conCaja = permite(negocio, 'caja');
  const faltan = diasQueFaltan(negocio, turno);
  const yaEmpezo = empezo(turno, ahoraEn(negocio.zonaHoraria));
  const cobrado = pagado(turno);

  const acciones =
    modo === 'reprogramar' ? (
      <>
        <Boton variante="plano" onClick={() => setModo('detalle')}>
          Volver
        </Boton>
        <Boton disabled={nuevo?.hora == null} cargando={ocupado} onClick={reprogramar}>
          {nuevo?.hora != null ? `Mover a ${fechaCorta(nuevo.fecha)} ${aHora(nuevo.hora)}` : 'Elegí un horario'}
        </Boton>
      </>
    ) : modo === 'cancelar' ? (
      <>
        <Boton variante="plano" onClick={() => setModo('detalle')}>
          Volver
        </Boton>
        <Boton variante="peligro" cargando={ocupado} onClick={cancelar}>
          Cancelar turno
        </Boton>
      </>
    ) : confirmado ? (
      <div className="acciones-turno">
        {conCaja && !turno.pago && (
          <Boton icono="payments" disabled={ocupado} onClick={() => setCobrando(turno)}>
            Cobrar
          </Boton>
        )}
        {yaEmpezo && (
          <>
            <Boton variante={conCaja && !turno.pago ? 'tonal' : 'lleno'} icono="task_alt" disabled={ocupado} onClick={() => estado('completado', 'Marcado como asistió')}>
              Asistió
            </Boton>
            <Boton variante="borde" icono="person_off" disabled={ocupado} onClick={() => estado('ausente', 'Marcado como que no vino')}>
              No vino
            </Boton>
          </>
        )}
        {cobrado > 0 && <QuitarCobro turno={turno} ocupado={ocupado} quitar={quitarCobro} />}
        <Boton variante="borde" icono="event_repeat" onClick={() => setModo('reprogramar')}>
          Reprogramar
        </Boton>
        <Boton variante="peligro-borde" icono="event_busy" className="acciones-turno-fin" onClick={() => setModo('cancelar')}>
          Cancelar
        </Boton>
      </div>
    ) : turno.estado !== 'cancelado' ? (
      <div className="acciones-turno">
        {conCaja && !turno.pago && (
          <Boton icono="payments" disabled={ocupado} onClick={() => setCobrando(turno)}>
            Cobrar
          </Boton>
        )}
        {cobrado > 0 && <QuitarCobro turno={turno} ocupado={ocupado} quitar={quitarCobro} />}
        <Boton variante="borde" icono="undo" className="acciones-turno-fin" disabled={ocupado} onClick={() => estado('confirmado', 'Volvió a confirmado')}>
          Volver a confirmado
        </Boton>
      </div>
    ) : cobrado > 0 ? (
      <Boton variante="borde" icono="undo" disabled={ocupado} onClick={() => quitarCobro(undefined, 'Devolución descontada de la caja')}>
        Devolver {pesos(cobrado)}
      </Boton>
    ) : null;

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo={modo === 'reprogramar' ? 'Reprogramar' : modo === 'cancelar' ? 'Cancelar turno' : turno.cliente.nombre}
      subtitulo={`${turno.servicioNombre} · ${fechaCorta(turno.fecha)} ${aHora(turno.hora)}`}
      ancho={modo === 'reprogramar' ? 'l' : 'm'}
      acciones={acciones}
    >
      {error && <Aviso tono="error">{error}</Aviso>}

      {modo === 'detalle' && (
        <div className="detalle">
          <div className="detalle-estado">
            <EstadoTurno estado={turno.estado} />
            <InsigniaCobro turno={turno} />
            {!turno.visto && <span className="insignia insignia-nuevo">Nuevo</span>}
          </div>
          <dl className="datos-lista">
            <div>
              <dt>
                <Icono n="calendar_month" tam={20} />
              </dt>
              <dd>
                <span className="t-titulo detalle-fecha">{fechaLarga(turno.fecha)}</span>
                <span className="apagado numeros">
                  {aHora(turno.hora)} a {aHora(turno.hora + turno.duracion)} · {duracionTexto(turno.duracion)}
                </span>
              </dd>
            </div>
            <div>
              <dt>
                <Icono n="person" tam={20} />
              </dt>
              <dd>
                <span>{turno.personaNombre}</span>
                {turno.eligioCualquiera && <span className="apagado">Eligió "{voc.cualquiera}"</span>}
              </dd>
            </div>
            <div>
              <dt>
                <Icono n="call" tam={20} />
              </dt>
              <dd>
                <span className="numeros">{telefonoLegible(turno.clienteId)}</span>
                <span className="detalle-contacto">
                  <a href={linkWhatsApp(turno.clienteId)} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                  {confirmado && faltan >= 0 && turno.token && (
                    <a href={linkRecordar(negocio, turno)} target="_blank" rel="noreferrer" onClick={() => !turno.recordado && datos.marcarRecordado(negocio.id, turno.id).catch(() => {})}>
                      {turno.recordado ? 'Recordar de nuevo' : 'Recordarle el turno'}
                    </a>
                  )}
                  <a href={`tel:+${turno.clienteId}`}>Llamar</a>
                </span>
              </dd>
            </div>
            {turno.cliente.extra && (
              <div>
                <dt>
                  <Icono n="info" tam={20} />
                </dt>
                <dd>
                  <span className="apagado t-chico">{negocio.campoExtra?.etiqueta ?? 'Dato extra'}</span>
                  <span>{turno.cliente.extra}</span>
                </dd>
              </div>
            )}
            <Plata turno={turno} negocio={negocio} conCaja={conCaja} />
            <div>
              <dt>
                <Icono n="history" tam={20} />
              </dt>
              <dd>
                <span>
                  {ORIGENES[turno.origen] ?? ORIGENES.web} · {haceCuanto(turno.creado)}
                </span>
                {turno.asistencia === 'confirmada' && turno.estado === 'confirmado' && (
                  <span className="apagado">Confirmó que viene{turno.asistenciaEn ? ` · ${haceCuanto(turno.asistenciaEn)}` : ''}</span>
                )}
                {turno.historial?.length > 0 && (
                  <span className="apagado">
                    Antes: {turno.historial.map((h) => `${fechaCorta(h.fecha)} ${aHora(h.hora)}`).join(', ')}
                  </span>
                )}
                {turno.estado === 'cancelado' && (
                  <span className="apagado">
                    Lo canceló {turno.canceladoPor === 'negocio' ? 'el negocio' : 'el cliente'}
                    {turno.motivo ? `: "${turno.motivo}"` : ''}
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {modo === 'reprogramar' && (
        <div className="formulario">
          {personas.length > 1 && (
            <Selector
              etiqueta={voc.persona}
              value={personaId}
              onChange={(e) => {
                setPersonaId(e.target.value);
                setNuevo(null);
              }}
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Selector>
          )}
          <SelectorHorario
            key={personaId}
            negocio={negocio}
            catalogo={catalogo}
            servicio={servicioDuracion}
            personaId={personaId}
            valor={nuevo}
            alElegir={elegir}
            ignorarTurno={turno}
            staff
          />
          <p className="t-chico apagado">{avisaCambio ? 'El cliente recibe el aviso del cambio por WhatsApp.' : 'El aviso de cambio está apagado: contale vos del horario nuevo.'}</p>
        </div>
      )}

      {modo === 'cancelar' && (
        <div className="formulario">
          <p className="t-cuerpo">
            {turno.cliente.nombre} · {fechaLarga(turno.fecha)} a las {aHora(turno.hora)}. El horario queda libre para otra reserva.
          </p>
          <Campo etiqueta="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
          {avisaCancelacion ? (
            <Interruptor marcado={avisarCliente} alCambiar={setAvisarCliente} detalle="Le llega un WhatsApp con el link para sacar otro turno">
              Avisarle al cliente
            </Interruptor>
          ) : (
            <p className="t-chico apagado">El aviso de cancelación está apagado: avisale vos que el turno no va.</p>
          )}
          {cobrado > 0 && (
            <Interruptor marcado={devolver} alCambiar={setDevolver} detalle={devolver ? 'Se descuenta de la caja' : 'La plata queda en la caja'}>
              Devolverle {pesos(cobrado)}
            </Interruptor>
          )}
        </div>
      )}
      <Cobrar turno={cobrando} negocio={negocio} alCerrar={() => setCobrando(null)} />
    </Hoja>
  );
}
