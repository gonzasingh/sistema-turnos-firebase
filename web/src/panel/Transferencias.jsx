import { useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { pesos } from '../formato.js';
import { Boton, Icono, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Tarjeta } from './comun.jsx';
import { hastaCuando } from '../../../compartido/cobros.js';
import { aHora, fechaCorta } from '../../../compartido/fechas.js';
import { saleAviso } from '../../../compartido/mensajes.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

function situacion(t, zona) {
  if (t.sinLugar) return { clase: 'insignia-error', texto: 'Horario ocupado', detalle: 'Transfirió fuera de plazo y otra persona tomó el horario. Dale otro o devolvele la plata.' };
  if (t.avisado) return { clase: 'insignia-nuevo', texto: 'Dice que transfirió', detalle: `Avisó ${haceCuanto(t.avisado)}. Mirá tu cuenta y confirmalo.` };
  if (t.vence < Date.now()) return { clase: 'insignia-neutro', texto: 'Venció', detalle: 'No avisó a tiempo y el horario quedó libre. Si la plata te llegó, podés confirmarlo igual.' };
  return { clase: 'insignia-espera', texto: 'Falta que transfiera', detalle: `El horario se guarda hasta ${hastaCuando(t.vence, zona)}.` };
}

// Las reservas que esperan que el negocio vea la plata en su cuenta. Recién al confirmarlas son un turno y sale el mensaje.
export default function Transferencias({ negocio, lista }) {
  const avisar = useAvisos();
  const [ocupado, setOcupado] = useState(null);
  if (!lista.length) return null;

  const hacer = async (t, accion, listo) => {
    setOcupado(t.id);
    try {
      await accion({ negocioId: negocio.id, turnoId: t.id });
      avisar(listo, { icono: 'check_circle' });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setOcupado(null);
    }
  };
  const confirmar = (t) =>
    hacer(t, datos.confirmarTransferencia, `Turno de ${t.cliente.nombre} confirmado.${saleAviso(negocio, 'confirmacion') ? ' Le mandamos los datos por WhatsApp.' : ''}`);
  const liberar = (t) => {
    const libre = t.sinLugar || (!t.avisado && t.vence < Date.now());
    if (!libre && !window.confirm(`¿Liberar el horario de ${t.cliente.nombre}? No le mandamos ningún mensaje: si hace falta, escribile vos.`)) return;
    hacer(t, datos.cancelarTurno, libre ? 'Listo, lo sacamos de la lista' : 'Horario liberado');
  };

  return (
    <Tarjeta className="transferencias" titulo="Transferencias por confirmar" accion={<span className="t-chico apagado numeros">{lista.length}</span>}>
      <ul>
        {lista.map((t) => {
          const s = situacion(t, negocio.zonaHoraria);
          const libre = t.sinLugar || (!t.avisado && t.vence < Date.now());
          return (
            <li key={t.id}>
              <div className="transferencias-datos">
                <p className="t-titulo">
                  {t.cliente.nombre} <span className={`insignia ${s.clase}`}>{s.texto}</span>
                </p>
                <p className="t-chico apagado numeros">
                  {fechaCorta(t.fecha)} {aHora(t.hora)} · {t.servicioNombre} con {t.personaNombre}
                </p>
                <p className="t-chico apagado">{s.detalle}</p>
              </div>
              <strong className="transferencias-monto numeros">{pesos(t.monto)}</strong>
              <div className="transferencias-acciones">
                {!t.sinLugar && (
                  <Boton tam="c" variante={t.avisado ? 'lleno' : 'tonal'} icono="check" disabled={ocupado === t.id} onClick={() => confirmar(t)}>
                    Me llegó, confirmar
                  </Boton>
                )}
                <Boton como="a" tam="c" variante="borde" icono="chat" href={linkWhatsApp(t.clienteId)} target="_blank" rel="noreferrer">
                  Escribirle
                </Boton>
                <Boton tam="c" variante="plano" disabled={ocupado === t.id} onClick={() => liberar(t)}>
                  {libre ? 'Quitar' : t.avisado ? 'No llegó, liberar' : 'Liberar horario'}
                </Boton>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="t-chico apagado transferencias-nota">
        <Icono n="chat" tam={16} /> La confirmación le sale al cliente recién cuando tocás “Me llegó”.
      </p>
    </Tarjeta>
  );
}
