import { useEffect, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { useCopiar } from '../hooks.js';
import { Aviso, Boton, Girador, Hoja, useAvisos } from '../ui/index.jsx';

const enGoogle = (url) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url.replace(/^https?:/, 'webcal:'))}`;

export default function GoogleCalendar({ negocio, abierta, alCerrar }) {
  const avisar = useAvisos();
  const copiar = useCopiar();
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  const [cambiando, setCambiando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    if (!abierta || url) return;
    setError(null);
    datos
      .calendarioDelNegocio({ negocioId: negocio.id })
      .then((r) => setUrl(r.url))
      .catch((e) => setError(mensajeDeError(e)));
  }, [abierta, url, negocio.id]);

  const cambiar = async () => {
    setCambiando(true);
    try {
      setUrl((await datos.calendarioDelNegocio({ negocioId: negocio.id, nuevo: true })).url);
      setConfirmar(false);
      avisar('Listo: el link anterior dejó de funcionar. Sumá el nuevo.', { icono: 'check_circle' });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setCambiando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Tus turnos en Google Calendar"
      subtitulo="Cada turno aparece con el servicio, quién atiende y el WhatsApp del cliente"
      acciones={
        url && (
          <Boton como="a" icono="calendar_add_on" href={enGoogle(url)} target="_blank" rel="noreferrer">
            Agregar a Google Calendar
          </Boton>
        )
      }
    >
      <div className="formulario">
        {error ? (
          <Aviso tono="error">{error}</Aviso>
        ) : !url ? (
          <Girador />
        ) : (
          <>
            <p className="t-cuerpo">
              Tocá <strong>Agregar a Google Calendar</strong> y confirmá. Si no se abre, en Google Calendar entrá a <strong>Otros calendarios › + › Desde URL</strong> y pegá este link:
            </p>
            <div className="calendario-link">
              <code className="t-chico">{url}</code>
              <Boton variante="tonal" tam="c" icono="content_copy" onClick={() => copiar(url, 'Link copiado')}>
                Copiar
              </Boton>
            </div>
            <Aviso icono="schedule">Google lo actualiza solo, cada algunas horas. Para ver un turno recién sacado, mirá la Agenda.</Aviso>
            <p className="t-chico apagado">
              Sirve también para el calendario del iPhone y para Outlook. No compartas el link: quien lo tenga ve tus turnos y los datos de tus clientes.
            </p>
            {confirmar ? (
              <Aviso
                tono="alerta"
                accion={
                  <Boton variante="tonal" tam="c" cargando={cambiando} onClick={cambiar}>
                    Cambiarlo
                  </Boton>
                }
              >
                El link de ahora deja de funcionar y vas a tener que sumar el nuevo en cada calendario.
              </Aviso>
            ) : (
              <Boton variante="plano" tam="c" icono="link_off" onClick={() => setConfirmar(true)}>
                Cambiar el link
              </Boton>
            )}
          </>
        )}
      </div>
    </Hoja>
  );
}
