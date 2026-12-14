import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Hoja, Icono, Interruptor, Selector, Vacio, useAvisos } from '../ui/index.jsx';
import { Encabezado } from './comun.jsx';
import { duracionTexto } from '../../../compartido/fechas.js';

const DURACIONES = Array.from({ length: 24 }, (_, i) => (i + 1) * 15);
const precio = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

function EditarServicio({ servicio, abierta, negocio, alCerrar }) {
  const avisar = useAvisos();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setForm({
      nombre: servicio?.nombre ?? '',
      duracion: servicio?.duracion ?? 30,
      precio: servicio?.precio ?? '',
      activo: servicio?.activo !== false,
      mostrarDuracion: servicio?.mostrarDuracion !== false
    });
    setError(null);
    setConfirmar(false);
  }, [abierta, servicio]);

  if (!form) return null;

  const guardar = async () => {
    if (!form.nombre.trim()) return setError('Escribí el nombre');
    const valor = form.precio === '' ? null : Number(form.precio);
    if (valor != null && (Number.isNaN(valor) || valor < 0)) return setError('El precio tiene que ser un número');
    setGuardando(true);
    try {
      await datos.guardarServicio(negocio.id, {
        ...(servicio ? { id: servicio.id } : { orden: Date.now() }),
        nombre: form.nombre.trim(),
        duracion: Number(form.duracion),
        precio: valor,
        activo: form.activo,
        mostrarDuracion: form.mostrarDuracion
      });
      avisar('Guardado', { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async () => {
    setGuardando(true);
    try {
      await datos.borrarServicio(negocio.id, servicio.id);
      avisar(`Borraste "${servicio.nombre}"`);
      alCerrar();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo={servicio ? servicio.nombre : `Nuevo ${negocio.voc.servicio.toLowerCase()}`}
      acciones={
        confirmar ? (
          <>
            <Boton variante="plano" onClick={() => setConfirmar(false)}>
              Volver
            </Boton>
            <Boton variante="peligro" cargando={guardando} onClick={borrar}>
              Sí, borrar
            </Boton>
          </>
        ) : (
          <>
            {servicio && (
              <Boton variante="plano" className="empujar-izq" icono="delete" onClick={() => setConfirmar(true)}>
                Borrar
              </Boton>
            )}
            <Boton cargando={guardando} onClick={guardar}>
              Guardar
            </Boton>
          </>
        )
      }
    >
      {confirmar ? (
        <p className="t-cuerpo">Los turnos ya reservados no cambian. Si querés que deje de aparecer por un tiempo, mejor desactivalo.</p>
      ) : (
        <div className="formulario">
          <Campo etiqueta="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={60} />
          <div className="dos-columnas">
            <Selector etiqueta="Duración" value={form.duracion} onChange={(e) => setForm({ ...form, duracion: e.target.value })}>
              {DURACIONES.map((d) => (
                <option key={d} value={d}>
                  {duracionTexto(d)}
                </option>
              ))}
            </Selector>
            <Campo etiqueta="Precio (opcional)" type="number" inputMode="numeric" min="0" icono="payments" value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} />
          </div>
          <Interruptor marcado={form.mostrarDuracion} alCambiar={(v) => setForm({ ...form, mostrarDuracion: v })} detalle="La duración igual se usa para armar la agenda">
            Mostrar el tiempo aproximado al cliente
          </Interruptor>
          <Interruptor marcado={form.activo} alCambiar={(v) => setForm({ ...form, activo: v })} detalle={form.activo ? 'Se puede reservar' : 'No aparece en la página de reservas'}>
            Disponible
          </Interruptor>
          {error && <Aviso tono="error">{error}</Aviso>}
        </div>
      )}
    </Hoja>
  );
}

export default function Servicios() {
  const { negocio, catalogo } = useOutletContext();
  const voc = negocio.voc;
  const [elegido, setElegido] = useState(null);
  const [abierta, setAbierta] = useState(false);
  const abrir = (s) => {
    setElegido(s);
    setAbierta(true);
  };

  return (
    <div className="pagina">
      <Encabezado titulo={voc.servicios} detalle="Lo que se puede reservar y cuánto dura">
        <Boton icono="add" onClick={() => abrir(null)}>
          Nuevo
        </Boton>
      </Encabezado>
      {catalogo.servicios.length === 0 ? (
        <Vacio icono={voc.icono} titulo={`Cargá el primer ${voc.servicio.toLowerCase()}`} accion={<Boton variante="tonal" icono="add" onClick={() => abrir(null)}>Nuevo</Boton>} />
      ) : (
        <ul className="lista-grupo">
          {catalogo.servicios.map((s) => {
            const quienes = catalogo.equipo.filter((p) => p.activo !== false && (!p.servicios?.length || p.servicios.includes(s.id)));
            return (
              <li key={s.id}>
                <button type="button" className="fila" onClick={() => abrir(s)}>
                  <span className="icono-redondo">
                    <Icono n="timer" tam={22} />
                  </span>
                  <span className="fila-texto">
                    <span className="t-titulo">
                      {s.nombre}
                      {s.activo === false && <span className="insignia insignia-neutro con-margen">Oculto</span>}
                    </span>
                    <span className="t-chico apagado numeros">
                      {duracionTexto(s.duracion)}
                      {s.precio ? ` · ${precio.format(s.precio)}` : ''} · {quienes.length ? quienes.map((p) => p.nombre).join(', ') : 'nadie lo hace'}
                    </span>
                  </span>
                  <span className="fila-fin">
                    <Icono n="edit" tam={20} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <EditarServicio servicio={elegido} abierta={abierta} negocio={negocio} alCerrar={() => setAbierta(false)} />
    </div>
  );
}
