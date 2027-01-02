import { useEffect, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Boton, Hoja, useAvisos } from '../ui/index.jsx';
import { plural } from '../formato.js';
import { paraBorrar } from '../../../compartido/limpieza.js';

// de: 'mensajes', 'chats' o 'cancelados'. cuales: { ids } o { cuales }, como los espera borrarRegistros.
export function useBorrar(negocio, de, [uno, varios]) {
  const avisar = useAvisos();
  const [borrando, setBorrando] = useState(null);
  const borrar = async (cuales) => {
    setBorrando(cuales.ids?.[0] ?? cuales.cuales);
    try {
      const { borrados } = await datos.borrarRegistros({ negocioId: negocio.id, de, ...cuales });
      avisar(borrados ? `Borraste ${plural(borrados, uno, varios)}` : 'No había nada para borrar', { icono: 'delete' });
      return true;
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
      return false;
    } finally {
      setBorrando(null);
    }
  };
  return { borrando, borrar };
}

// Borra un grupo entero. Cada opción muestra cuántos son antes de confirmar.
// lista puede ser null mientras carga; tope es cuántos trae como mucho la escucha: si llegó, puede haber más.
// opciones: [{ valor, texto, detalle, ids }]. Con ids se borran esos; sin ids, el grupo que se llama valor.
export default function BorrarVarios({ negocio, de, nombres, titulo, lista, tope = Infinity, opciones, abierta, alCerrar, children }) {
  const { borrando, borrar } = useBorrar(negocio, de, nombres);
  const [elegida, setElegida] = useState(null);
  useEffect(() => {
    if (abierta) setElegida(null);
  }, [abierta]);

  const conCantidad = opciones.map((o) => ({ ...o, cantidad: o.ids ? o.ids.length : paraBorrar(de, lista ?? [], o.valor).length }));
  const actual = conCantidad.find((o) => o.valor === elegida && o.cantidad > 0) ?? conCantidad.find((o) => o.cantidad > 0);
  const mas = (lista?.length ?? 0) >= tope;

  const confirmar = async () => {
    if (await borrar(actual.ids ? { ids: actual.ids } : { cuales: actual.valor })) alCerrar();
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo={titulo}
      subtitulo="No se puede deshacer"
      acciones={
        <>
          <Boton variante="plano" onClick={alCerrar}>
            Volver
          </Boton>
          <Boton variante="peligro" icono="delete" cargando={borrando != null} disabled={!actual} onClick={confirmar}>
            {!actual ? 'Nada para borrar' : mas && !actual.ids ? 'Borrar' : `Borrar ${plural(actual.cantidad, ...nombres)}`}
          </Boton>
        </>
      }
    >
      <fieldset className="borrar-opciones" disabled={borrando != null}>
        <legend className="solo-lector">Cuáles borrar</legend>
        {conCantidad.map((o) => (
          <label key={o.valor} className={o.cantidad ? '' : 'sin-nada'}>
            <input type="radio" name={`borrar-${de}`} checked={actual?.valor === o.valor} disabled={!o.cantidad} onChange={() => setElegida(o.valor)} />
            <span className="fila-texto">
              <span className="t-titulo">{o.texto}</span>
              <span className="t-chico apagado">{o.detalle}</span>
            </span>
            <span className="t-chico apagado numeros">{lista == null && !o.ids ? '…' : `${o.cantidad}${mas && !o.ids ? '+' : ''}`}</span>
          </label>
        ))}
      </fieldset>
      {children && <p className="t-chico apagado borrar-nota">{children}</p>}
    </Hoja>
  );
}
