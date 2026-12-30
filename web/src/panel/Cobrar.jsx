import { useEffect, useRef, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Chip, Hoja, Segmentado, useAvisos } from '../ui/index.jsx';
import { pesos } from '../formato.js';
import { empezo, falta } from '../../../compartido/cobros.js';
import { ahoraEn } from '../../../compartido/fechas.js';
import { MEDIOS_PAGO } from '../../../compartido/negocio.js';

export default function Cobrar({ turno, negocio, alCerrar }) {
  const avisar = useAvisos();
  const [tipo, setTipo] = useState('pago');
  const [monto, setMonto] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const ultimo = useRef(turno);
  if (turno) ultimo.current = turno;
  const t = ultimo.current;

  useEffect(() => {
    if (!turno) return;
    setTipo('pago');
    setMonto(falta(turno) || '');
    setMedio('efectivo');
    setError(null);
  }, [turno?.id, Boolean(turno)]);

  if (!t) return null;

  const valor = Number(monto);
  const antes = !empezo(t, ahoraEn(negocio.zonaHoraria));
  const sena = tipo === 'sena';
  const resta = sena && t.precio ? t.precio - valor : null;

  const escribir = (nuevo) => {
    setMonto(nuevo);
    setError(null);
  };

  const elegir = (nuevo) => {
    setTipo(nuevo);
    escribir(nuevo === 'sena' ? '' : falta(t) || '');
  };

  const cobrar = async () => {
    if (monto === '' || Number.isNaN(valor) || valor < 0 || (sena && !valor)) return setError(sena ? 'Escribí cuánto dejó de seña' : 'Escribí cuánto cobraste');
    setGuardando(true);
    try {
      await datos.cobrarTurno({ negocioId: negocio.id, turnoId: t.id, tipo, medio, monto: valor });
      avisar(sena ? `Seña de ${pesos(valor)} en la caja` : `Cobraste ${pesos(valor)}`, { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const nota = sena
    ? resta > 0 && valor > 0
      ? `Quedan ${pesos(resta)} por cobrar.`
      : valor > 0 && resta !== null
        ? 'Cubre todo el precio: el turno queda pagado.'
        : 'Lo que falta lo cobrás cuando venga.'
    : t.estado !== 'confirmado'
      ? null
      : antes
        ? 'El turno sigue confirmado y la plata entra en la caja de hoy.'
        : 'El turno queda marcado como que asistió.';

  return (
    <Hoja
      abierta={Boolean(turno)}
      alCerrar={alCerrar}
      titulo={`Cobrar a ${t.cliente.nombre.split(' ')[0]}`}
      subtitulo={`${t.servicioNombre} con ${t.personaNombre}`}
      acciones={
        <Boton tam="g" className="boton-ancho" icono="payments" cargando={guardando} onClick={cobrar}>
          {sena ? 'Cobrar seña' : 'Cobrar'} {valor > 0 ? pesos(valor) : ''}
        </Boton>
      }
    >
      <div className="formulario">
        {antes && !t.sena && t.estado === 'confirmado' && (
          <Segmentado
            etiqueta="Qué paga"
            valor={tipo}
            alCambiar={elegir}
            opciones={[
              { valor: 'pago', texto: 'Todo' },
              { valor: 'sena', texto: 'Una seña' }
            ]}
          />
        )}
        {t.sena && (
          <p className="t-cuerpo">
            Ya dejó {pesos(t.sena.monto)} de seña{t.sena.online ? ' por Mercado Pago al reservar' : ''}.
          </p>
        )}
        <Campo etiqueta={sena ? 'Seña' : 'Monto'} type="number" inputMode="numeric" min="0" icono="payments" value={monto} onChange={(e) => escribir(e.target.value)} />
        <div className="chips" role="group" aria-label="Medio de pago">
          {Object.entries(MEDIOS_PAGO).map(([id, nombre]) => (
            <Chip key={id} seleccionado={medio === id} onClick={() => setMedio(id)}>
              {nombre}
            </Chip>
          ))}
        </div>
        {nota && <p className="t-chico apagado">{nota}</p>}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Hoja>
  );
}
