import { useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { linkPublico } from '../ejemplo.js';
import { useAvisos } from '../ui/index.jsx';
import { ahoraEn, diasEntre } from '../../../compartido/fechas.js';
import { armarMensaje, linkMapa, linkReservas, linkTurno } from '../../../compartido/mensajes.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';

export function useAcciones(negocio, turno) {
  const avisar = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);

  const accion = async (fn, texto) => {
    setOcupado(true);
    setError(null);
    try {
      await fn();
      if (texto) avisar(texto, { icono: 'check_circle' });
      return true;
    } catch (e) {
      setError(mensajeDeError(e));
      return false;
    } finally {
      setOcupado(false);
    }
  };

  return {
    ocupado,
    error,
    setError,
    accion,
    estado: (e, texto) => accion(() => datos.cambiarEstado(negocio.id, turno.id, e), texto),
    quitarCobro: (tipo, texto = 'Cobro quitado de la caja') => accion(() => datos.quitarCobro({ negocioId: negocio.id, turnoId: turno.id, tipo }), texto)
  };
}

export function diasQueFaltan(negocio, turno) {
  return diasEntre(ahoraEn(negocio.zonaHoraria).fecha, turno.fecha);
}

export function linkRecordar(negocio, turno) {
  const base = linkPublico('').replace(/\/$/, '');
  const faltan = diasQueFaltan(negocio, turno);
  const { texto } = armarMensaje(faltan === 1 ? 'recordatorio24' : faltan === 0 ? 'recordatorio2' : 'confirmacion', {
    negocio,
    turno,
    link: linkTurno(base, negocio.id, turno.id, turno.token),
    linkReservas: linkReservas(base, negocio.id),
    linkMapa: linkMapa(base, negocio.id),
    hoy: ahoraEn(negocio.zonaHoraria).fecha
  });
  return linkWhatsApp(turno.clienteId, texto);
}
