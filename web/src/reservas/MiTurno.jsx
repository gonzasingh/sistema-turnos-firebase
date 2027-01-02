import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { pesos } from '../formato.js';
import { guardar, leerGuardado, useCatalogo } from '../hooks.js';
import { Aviso, Boton, Campo, Girador, Hoja, Vacio, useAvisos } from '../ui/index.jsx';
import Cabecera from './Cabecera.jsx';
import TarjetaTurno from './TarjetaTurno.jsx';
import Transferencia from './Transferencia.jsx';
import SelectorHorario from './SelectorHorario.jsx';
import { descargarIcs, linkGoogle } from './calendario.js';
import { actualizarRecordado, olvidarTurno, recordarTurno } from './mios.js';
import { esTransferencia } from '../../../compartido/cobros.js';
import { aHora, fechaCorta } from '../../../compartido/fechas.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

// Mientras espera el pago, la página vuelve a mirar cada tanto: el aviso de Mercado Pago confirma el turno en el servidor.
// Una transferencia la confirma una persona: alcanza con mirar más espaciado.
const CADA = 4000;
const CADA_TRANSFERENCIA = 15000;

export default function MiTurno() {
  const negocio = useOutletContext();
  const { turnoId } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t');
  // Mercado Pago vuelve con el número de pago y cómo salió.
  const pagoId = params.get('payment_id') ?? params.get('collection_id');
  const salioPago = params.get('collection_status') ?? params.get('status');
  const avisar = useAvisos();
  const { catalogo } = useCatalogo(negocio.id);
  const [turno, setTurno] = useState(null);
  const [error, setError] = useState(null);
  const [cambiando, setCambiando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [nuevo, setNuevo] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [errorAccion, setErrorAccion] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const t = await datos.verTurno({ negocioId: negocio.id, turnoId, token, ...(pagoId && pagoId !== 'null' ? { pagoId } : {}) });
      setTurno(t);
      // Se recuerda en este dispositivo recién cuando el pago confirma el turno.
      const pendiente = `turnos:apagar:${negocio.id}`;
      if (t.estado === 'confirmado' && leerGuardado(pendiente, null) === turnoId) {
        recordarTurno(negocio.id, { ...t, token });
        guardar(pendiente, null);
      } else if (t.estado === 'confirmado') actualizarRecordado(negocio.id, { ...t, token });
      else if (!['esperando_pago', 'completado', 'ausente'].includes(t.estado)) olvidarTurno(negocio.id, turnoId);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }, [negocio.id, turnoId, token, pagoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const esperando = turno?.estado === 'esperando_pago';
  const porTransferencia = esTransferencia(turno?.pago);
  useEffect(() => {
    if (!esperando) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') cargar();
    }, porTransferencia ? CADA_TRANSFERENCIA : CADA);
    return () => clearInterval(id);
  }, [esperando, porTransferencia, cargar]);

  const elegir = useCallback((v) => {
    setNuevo(v);
    if (v.perdido) setErrorAccion('Ese horario se acaba de ocupar. Elegí otro.');
    else setErrorAccion(null);
  }, []);

  const confirmarCambio = async () => {
    setOcupado(true);
    setErrorAccion(null);
    try {
      const r = await datos.cambiarTurno({ negocioId: negocio.id, turnoId, token, fecha: nuevo.fecha, hora: nuevo.hora, personaId: turno.personaId });
      setTurno({ ...turno, ...r });
      actualizarRecordado(negocio.id, { ...turno, ...r, token });
      setCambiando(false);
      avisar(`Listo, tu turno ahora es el ${fechaCorta(r.fecha)} a las ${aHora(r.hora)}`, { icono: 'check_circle' });
    } catch (e) {
      setErrorAccion(mensajeDeError(e));
    } finally {
      setOcupado(false);
    }
  };

  const confirmarCancelacion = async () => {
    setOcupado(true);
    setErrorAccion(null);
    try {
      await datos.cancelarTurno({ negocioId: negocio.id, turnoId, token, motivo });
      setTurno({ ...turno, estado: 'cancelado', modificable: false });
      olvidarTurno(negocio.id, turnoId);
      setCancelando(false);
    } catch (e) {
      setErrorAccion(mensajeDeError(e));
    } finally {
      setOcupado(false);
    }
  };

  const numero = negocio.whatsapp?.numero?.replace(/\D/g, '');
  const link = typeof window !== 'undefined' ? window.location.href : '';

  if (error) {
    return (
      <div className="reserva">
        <Cabecera negocio={negocio} />
        <main className="pantalla-centro">
          <Vacio icono="link" titulo={error} accion={<Boton como={Link} to={`/${negocio.id}`} variante="tonal">Sacar un turno</Boton>}>
            Fijate que el link esté completo o escribile al negocio.
          </Vacio>
        </main>
      </div>
    );
  }

  if (!turno) {
    return (
      <div className="reserva">
        <Cabecera negocio={negocio} />
        <main className="pantalla-centro">
          <Girador tam={48} />
        </main>
      </div>
    );
  }

  if (['esperando_pago', 'vencido', 'sin_lugar'].includes(turno.estado)) {
    if (porTransferencia) return <Transferencia negocio={negocio} turno={turno} turnoId={turnoId} token={token} alCambiar={cargar} />;
    return <EsperaDelPago negocio={negocio} turno={turno} salioPago={salioPago} turnoId={turnoId} token={token} alCambiar={cargar} />;
  }

  const cancelado = turno.estado === 'cancelado';
  const servicio = { ...catalogo?.servicios.find((s) => s.id === turno.servicioId), id: turno.servicioId, nombre: turno.servicioNombre, duracion: turno.duracion };

  return (
    <div className="reserva">
      <Cabecera negocio={negocio} />
      <main className="mi-turno">
        <div className="reserva-intro">
          <h1 className="t-titular">{cancelado ? 'Este turno está cancelado' : turno.estado === 'confirmado' ? `${turno.cliente.nombre.split(' ')[0]}, este es tu turno` : 'Este turno ya pasó'}</h1>
        </div>

        <TarjetaTurno negocio={negocio} turno={turno} tachado={cancelado} />

        {cancelado ? (
          <div className="mi-turno-acciones">
            <Boton como={Link} to={`/${negocio.id}`} tam="g" icono="event_available">
              Sacar otro turno
            </Boton>
          </div>
        ) : turno.modificable ? (
          <>
            <div className="mi-turno-acciones">
              <Boton tam="g" icono="event_repeat" onClick={() => { setNuevo(null); setErrorAccion(null); setCambiando(true); }}>
                Cambiar día u horario
              </Boton>
              <Boton tam="g" variante="peligro-borde" icono="event_busy" onClick={() => { setErrorAccion(null); setCancelando(true); }}>
                Cancelar turno
              </Boton>
            </div>
            <div className="mi-turno-secundarias">
              <Boton como="a" variante="borde" icono="calendar_add_on" href={linkGoogle(negocio, turno, link)} target="_blank" rel="noreferrer">
                Google Calendar
              </Boton>
              <Boton variante="borde" icono="calendar_month" onClick={() => descargarIcs(negocio, turno, link)}>
                Otro calendario
              </Boton>
            </div>
          </>
        ) : turno.estado === 'confirmado' ? (
          <Aviso tono="info" icono="schedule">
            Falta poco para el turno y ya no se puede cambiar desde acá.
            {numero ? ' Si no podés venir, escribinos por WhatsApp.' : ' Si no podés venir, avisale al negocio.'}
            {numero && (
              <p style={{ marginTop: 8 }}>
                <a href={linkWhatsApp(numero, `Hola, tengo turno el ${fechaCorta(turno.fecha)} a las ${aHora(turno.hora)}`)} target="_blank" rel="noreferrer">
                  Abrir WhatsApp
                </a>
              </p>
            )}
          </Aviso>
        ) : null}
      </main>

      <Hoja
        abierta={cambiando}
        alCerrar={() => setCambiando(false)}
        titulo="Elegí el nuevo horario"
        subtitulo={`${turno.servicioNombre} con ${turno.personaNombre}`}
        ancho="l"
        acciones={
          <>
            <Boton variante="plano" onClick={() => setCambiando(false)}>
              Volver
            </Boton>
            <Boton disabled={nuevo?.hora == null} cargando={ocupado} onClick={confirmarCambio}>
              {nuevo?.hora != null ? `Cambiar al ${fechaCorta(nuevo.fecha)} ${aHora(nuevo.hora)}` : 'Elegí un horario'}
            </Boton>
          </>
        }
      >
        {errorAccion && <Aviso tono="error">{errorAccion}</Aviso>}
        {catalogo && cambiando && (
          <SelectorHorario
            negocio={negocio}
            catalogo={catalogo}
            servicio={servicio}
            personaId={turno.personaId}
            valor={nuevo}
            alElegir={elegir}
            ignorarTurno={turno}
          />
        )}
      </Hoja>

      <Hoja
        abierta={cancelando}
        alCerrar={() => setCancelando(false)}
        titulo="¿Cancelar el turno?"
        subtitulo={`${fechaCorta(turno.fecha)} a las ${aHora(turno.hora)} · ${turno.servicioNombre}`}
        acciones={
          <>
            <Boton variante="plano" onClick={() => setCancelando(false)}>
              No, mantener
            </Boton>
            <Boton variante="peligro" cargando={ocupado} onClick={confirmarCancelacion}>
              Sí, cancelar
            </Boton>
          </>
        }
      >
        <div className="formulario">
          <p className="t-cuerpo apagado">El horario queda libre para otra persona. Si después querés venir, sacás uno nuevo.</p>
          <Campo etiqueta="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
          {errorAccion && <Aviso tono="error">{errorAccion}</Aviso>}
        </div>
      </Hoja>
    </div>
  );
}

// El horario está apartado hasta que Mercado Pago avisa el pago, o ya se liberó.
function EsperaDelPago({ negocio, turno, salioPago, turnoId, token, alCambiar }) {
  const [soltando, setSoltando] = useState(false);
  const [error, setError] = useState(null);
  const { pago } = turno;
  const que = pago.tipo === 'total' ? 'el turno' : 'la seña';
  const hasta = pago.vence ? new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: negocio.zonaHoraria }).format(new Date(pago.vence)) : null;
  const rechazado = ['rejected', 'failure', 'cancelled'].includes(salioPago);
  const enCamino = ['approved', 'pending', 'in_process'].includes(salioPago);

  const soltar = async () => {
    setSoltando(true);
    setError(null);
    try {
      await datos.cancelarTurno({ negocioId: negocio.id, turnoId, token });
      await alCambiar();
    } catch (e) {
      setError(mensajeDeError(e));
      setSoltando(false);
    }
  };

  const titulo = turno.estado === 'vencido' ? 'El horario se liberó' : turno.estado === 'sin_lugar' ? 'Ese horario ya se ocupó' : `Falta pagar ${que}`;

  return (
    <div className="reserva">
      <Cabecera negocio={negocio} />
      <main className="mi-turno">
        <div className="reserva-intro">
          <h1 className="t-titular">{titulo}</h1>
        </div>
        <TarjetaTurno negocio={negocio} turno={turno} tachado={turno.estado !== 'esperando_pago'} />

        {turno.estado === 'esperando_pago' ? (
          <>
            {enCamino ? (
              <Aviso tono="info" icono="hourglass_top">
                Estamos esperando que Mercado Pago confirme el pago. En cuanto llegue, el turno queda confirmado y te llega el WhatsApp.
              </Aviso>
            ) : rechazado ? (
              <Aviso tono="error">Mercado Pago no aprobó el pago. Probá de nuevo con otra tarjeta o con dinero en cuenta.</Aviso>
            ) : (
              <p className="t-cuerpo apagado">
                Para confirmar el turno pagá {que} de <strong className="numeros">{pesos(pago.monto)}</strong> con Mercado Pago.
                {hasta ? ` Te guardamos el horario hasta las ${hasta}.` : ''}
              </p>
            )}
            <div className="mi-turno-acciones">
              {pago.link && (
                <Boton como="a" href={pago.link} tam="g" icono="payments">
                  {rechazado ? 'Probar de nuevo' : `Pagar ${pesos(pago.monto)}`}
                </Boton>
              )}
              <Boton tam="g" variante="plano" cargando={soltando} onClick={soltar}>
                No quiero el turno
              </Boton>
            </div>
            {error && <Aviso tono="error">{error}</Aviso>}
          </>
        ) : (
          <>
            <p className="t-cuerpo apagado">
              {turno.estado === 'vencido'
                ? `No llegó el pago a tiempo y el horario quedó libre para otra persona. Si pagaste igual, escribile al negocio.`
                : `El pago llegó cuando el horario ya era de otra persona. Te devolvemos ${pesos(pago.monto)} a tu cuenta de Mercado Pago.`}
            </p>
            <div className="mi-turno-acciones">
              <Boton como={Link} to={`/${negocio.id}`} tam="g" icono="event_available">
                Elegir otro horario
              </Boton>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
