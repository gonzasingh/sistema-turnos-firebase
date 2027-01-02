import { useState } from 'react';
import { Link } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { pesos } from '../formato.js';
import { useCopiar } from '../hooks.js';
import { Aviso, Boton, Icono } from '../ui/index.jsx';
import Cabecera from './Cabecera.jsx';
import TarjetaTurno from './TarjetaTurno.jsx';
import { hastaCuando, nombreDelAlias } from '../../../compartido/cobros.js';
import { aHora, fechaLarga } from '../../../compartido/fechas.js';
import { saleAviso } from '../../../compartido/mensajes.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

function Dato({ etiqueta, valor, copia, aviso }) {
  const copiar = useCopiar();
  return (
    <li>
      <span className="fila-texto">
        <span className="t-chico apagado">{etiqueta}</span>
        <span className="transferencia-valor numeros">{valor}</span>
      </span>
      <Boton variante="tonal" tam="c" icono="content_copy" aria-label={`Copiar ${etiqueta.toLowerCase()}`} onClick={() => copiar(copia, aviso)}>
        Copiar
      </Boton>
    </li>
  );
}

// El último paso cuando la seña es por transferencia: el horario está guardado y el negocio confirma cuando ve la plata.
export default function Transferencia({ negocio, turno, turnoId, token, alCambiar }) {
  const [ocupado, setOcupado] = useState(null);
  const [error, setError] = useState(null);
  const { pago, estado } = turno;
  const esperando = estado === 'esperando_pago';
  const avisado = esperando && pago.avisado;
  const que = pago.tipo === 'total' ? 'el turno' : 'la seña';
  const numero = negocio.whatsapp?.numero?.replace(/\D/g, '');
  const cuando = `${fechaLarga(turno.fecha)} a las ${aHora(turno.hora)}`;
  const llega = saleAviso(negocio, 'confirmacion') ? ' y te llega el WhatsApp con todos los datos' : '. Lo ves en esta misma página';

  const hacer = (cual, accion) => async () => {
    setOcupado(cual);
    setError(null);
    try {
      await accion({ negocioId: negocio.id, turnoId, token });
      await alCambiar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setOcupado(null);
    }
  };
  const avisar = hacer('avisar', datos.avisarTransferencia);
  const soltar = hacer('soltar', datos.cancelarTurno);

  const escribirle = (texto, rotulo, variante) =>
    numero && (
      <Boton como="a" tam="g" variante={variante} icono="chat" href={linkWhatsApp(numero, texto)} target="_blank" rel="noreferrer">
        {rotulo}
      </Boton>
    );
  const comprobante = escribirle(`Hola, soy ${turno.cliente.nombre}. Te mando el comprobante de ${pesos(pago.monto)} por mi turno del ${cuando}.`, 'Mandar el comprobante', 'tonal');

  const titulo = avisado
    ? `Listo, ya le avisamos a ${negocio.nombre}`
    : esperando
      ? `Para finalizar, transferí ${que}`
      : estado === 'vencido'
        ? 'Se venció el plazo'
        : 'Ese horario ya se ocupó';

  return (
    <div className="reserva">
      <Cabecera negocio={negocio} />
      <main className="mi-turno">
        <div className="reserva-intro">
          <h1 className="t-titular">{titulo}</h1>
          <p className="t-cuerpo apagado">
            {avisado
              ? `Cuando vean la transferencia de ${pesos(pago.monto)}, tu turno queda confirmado${llega}.`
              : esperando
                ? `Te guardamos el horario hasta ${hastaCuando(pago.vence, negocio.zonaHoraria)}.`
                : estado === 'vencido'
                  ? 'El horario quedó libre para otra persona. Si ya habías transferido, avisanos: si nadie lo tomó, lo recuperás.'
                  : `${negocio.nombre} ya sabe que transferiste. Te van a escribir para darte otro horario o devolverte la plata.`}
          </p>
        </div>

        {esperando && !avisado && (
          <>
            <section className="transferencia" aria-label="Datos para transferir">
              <ul>
                <Dato etiqueta={nombreDelAlias(pago.alias)} valor={pago.alias} copia={pago.alias} aviso={`${nombreDelAlias(pago.alias)} copiado`} />
                <Dato etiqueta="Monto" valor={pesos(pago.monto)} copia={String(pago.monto)} aviso="Monto copiado" />
              </ul>
              {pago.titular && (
                <p className="t-chico">
                  A nombre de <strong>{pago.titular}</strong>
                </p>
              )}
            </section>
            <p className="t-chico apagado">
              Transferí desde tu banco o billetera y volvé a esta página. Tu turno queda confirmado cuando {negocio.nombre} vea la plata{llega}.
            </p>
          </>
        )}

        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="mi-turno-acciones">
          {avisado ? (
            comprobante
          ) : esperando ? (
            <>
              <Boton tam="g" icono="check_circle" cargando={ocupado === 'avisar'} disabled={Boolean(ocupado)} onClick={avisar}>
                Ya transferí
              </Boton>
              {comprobante}
              <Boton tam="g" variante="plano" cargando={ocupado === 'soltar'} disabled={Boolean(ocupado)} onClick={soltar}>
                No quiero el turno
              </Boton>
            </>
          ) : (
            <>
              <Boton como={Link} to={`/${negocio.id}`} tam="g" icono="event_available">
                Elegir otro horario
              </Boton>
              {estado === 'vencido' ? (
                <Boton tam="g" variante="tonal" cargando={Boolean(ocupado)} onClick={avisar}>
                  Ya había transferido
                </Boton>
              ) : (
                escribirle(`Hola, soy ${turno.cliente.nombre}. Transferí ${pesos(pago.monto)} por el turno del ${cuando} y el horario se ocupó.`, 'Escribirle al negocio', 'tonal')
              )}
            </>
          )}
        </div>

        <TarjetaTurno negocio={negocio} turno={turno} tachado={!esperando} />
        {avisado && (
          <p className="t-chico apagado transferencia-nota">
            <Icono n="schedule" tam={18} /> El horario sigue guardado mientras lo revisan. Ya podés cerrar esta página.
          </p>
        )}
      </main>
    </div>
  );
}
