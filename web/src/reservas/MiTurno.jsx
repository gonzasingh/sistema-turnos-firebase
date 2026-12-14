import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { useCatalogo } from '../hooks.js';
import { Aviso, Boton, Campo, Girador, Hoja, Vacio, useAvisos } from '../ui/index.jsx';
import Cabecera from './Cabecera.jsx';
import TarjetaTurno from './TarjetaTurno.jsx';
import SelectorHorario from './SelectorHorario.jsx';
import { descargarIcs, linkGoogle } from './calendario.js';
import { actualizarRecordado, olvidarTurno } from './mios.js';
import { aHora, fechaCorta } from '../../../compartido/fechas.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

export default function MiTurno() {
  const negocio = useOutletContext();
  const { turnoId } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t');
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
      setTurno(await datos.verTurno({ negocioId: negocio.id, turnoId, token }));
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }, [negocio.id, turnoId, token]);

  useEffect(() => {
    cargar();
  }, [cargar]);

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

  const cancelado = turno.estado === 'cancelado';
  const servicio = catalogo?.servicios.find((s) => s.id === turno.servicioId) ?? { id: turno.servicioId, nombre: turno.servicioNombre, duracion: turno.duracion };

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
