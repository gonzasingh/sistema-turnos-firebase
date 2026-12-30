import { useEffect, useRef, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Chip, Hoja, useAvisos } from '../ui/index.jsx';
import { pesos } from '../formato.js';
import { faltaCobrar, nombreDelCobro, pagadoDe } from '../../../compartido/cobros.js';
import { MEDIOS_PAGO } from '../../../compartido/negocio.js';

export default function Cobrar({ turno, negocio, alCerrar }) {
  const avisar = useAvisos();
  const [monto, setMonto] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const ultimo = useRef(turno);
  if (turno) ultimo.current = turno;
  const t = ultimo.current;

  useEffect(() => {
    if (!turno) return;
    setMonto(turno.pago?.monto ?? (turno.precio != null ? faltaCobrar(turno) : ''));
    setMedio(turno.pago?.medio ?? 'efectivo');
    setError(null);
  }, [turno?.id]);

  if (!t) return null;
  const sena = pagadoDe(t);

  const cobrar = async () => {
    const valor = Number(monto);
    if (monto === '' || Number.isNaN(valor) || valor < 0) return setError('Escribí cuánto cobraste');
    setGuardando(true);
    try {
      await datos.cobrar(negocio.id, t.id, { medio, monto: valor });
      avisar(`Cobraste ${pesos(valor)}`, { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={Boolean(turno)}
      alCerrar={alCerrar}
      titulo={`Cobrar a ${t.cliente.nombre.split(' ')[0]}`}
      subtitulo={`${t.servicioNombre} con ${t.personaNombre}`}
      acciones={
        <Boton tam="g" className="boton-ancho" icono="payments" cargando={guardando} onClick={cobrar}>
          Cobrar {Number(monto) > 0 ? pesos(Number(monto)) : ''}
        </Boton>
      }
    >
      <div className="formulario">
        {sena > 0 && (
          <Aviso tono="info" icono="verified">
            {t.adelanto.tipo === 'total' ? 'Ya pagó el turno' : `Ya pagó ${pesos(sena)} de ${nombreDelCobro(t.adelanto.tipo)}`} por Mercado Pago.
            {t.precio > 0 && t.adelanto.tipo !== 'total' ? ` Falta cobrar ${pesos(faltaCobrar(t))}.` : ''}
          </Aviso>
        )}
        <Campo etiqueta={sena > 0 ? 'Monto que cobrás ahora' : 'Monto'} type="number" inputMode="numeric" min="0" icono="payments" value={monto} onChange={(e) => setMonto(e.target.value)} />
        <div className="chips" role="group" aria-label="Medio de pago">
          {Object.entries(MEDIOS_PAGO).map(([id, nombre]) => (
            <Chip key={id} seleccionado={medio === id} onClick={() => setMedio(id)}>
              {nombre}
            </Chip>
          ))}
        </div>
        {t.estado === 'confirmado' && <p className="t-chico apagado">El turno queda marcado como que asistió.</p>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Hoja>
  );
}
