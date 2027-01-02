import { useEffect, useId, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, BotonIcono, Campo, ElegirImagen, Hoja, Icono, Interruptor, Miniatura, Segmentado, Selector, Vacio, useAvisos } from '../ui/index.jsx';
import { pesos, resumenDeOpciones } from '../formato.js';
import { achicarImagen } from '../imagen.js';
import { Encabezado } from './comun.jsx';
import { duracionTexto } from '../../../compartido/fechas.js';
import { MAX_OPCIONES, PUBLICOS, admiteVarias, opcionesDe } from '../../../compartido/opciones.js';
import { SUGERIDOS } from '../../../compartido/sugeridos.js';
import { RECARGO, conRecargo } from '../../../compartido/cobros.js';
import { serviciosEnPlan, topeServicios } from '../../../compartido/planes.js';
import { SoloPro } from './Plan.jsx';

const DURACIONES = Array.from({ length: 24 }, (_, i) => (i + 1) * 15);
const GRUPOS = [['', 'Para todos'], ...Object.entries(PUBLICOS)];

// '' es sin precio; undefined, que no es un número válido.
function leerPrecio(valor) {
  if (valor === '') return null;
  const n = Number(valor);
  return Number.isNaN(n) || n < 0 ? undefined : n;
}

function Duracion(props) {
  return (
    <Selector etiqueta="Duración" {...props}>
      {DURACIONES.map((d) => (
        <option key={d} value={d}>
          {duracionTexto(d)}
        </option>
      ))}
    </Selector>
  );
}

function Opciones({ opciones, duracion, alCambiar }) {
  const [para, setPara] = useState(() => GRUPOS.find(([valor]) => opciones.some((o) => o.para === valor))?.[0] ?? '');
  const cuantas = (valor) => opciones.filter((o) => o.para === valor).length;
  const cambiar = (id, cambios) => alCambiar(opciones.map((o) => (o.id === id ? { ...o, ...cambios } : o)));
  const agregar = () => alCambiar([...opciones, { id: Math.random().toString(36).slice(2, 10), nombre: '', para, precio: '', duracion }]);

  return (
    <section className="opciones-editor" aria-label="Opciones con su precio">
      <div>
        <p className="t-titulo">Opciones con su precio</p>
        <p className="t-chico apagado">Zonas del cuerpo, tamaños o tipos. El cliente elige al reservar.</p>
      </div>
      <Segmentado
        etiqueta="Para quién son"
        opciones={GRUPOS.map(([valor, texto]) => ({ valor, texto: cuantas(valor) ? `${texto} (${cuantas(valor)})` : texto }))}
        valor={para}
        alCambiar={setPara}
      />
      {opciones
        .filter((o) => o.para === para)
        .map((o) => (
          <div key={o.id} className="opcion-editor">
            <Campo etiqueta="Nombre" autoFocus={!o.nombre} value={o.nombre} onChange={(e) => cambiar(o.id, { nombre: e.target.value })} maxLength={60} />
            <Campo etiqueta="Precio" type="number" inputMode="numeric" min="0" value={o.precio} onChange={(e) => cambiar(o.id, { precio: e.target.value })} />
            <Duracion value={o.duracion} onChange={(e) => cambiar(o.id, { duracion: Number(e.target.value) })} />
            <BotonIcono icono="delete" etiqueta={`Quitar ${o.nombre || 'opción'}`} onClick={() => alCambiar(opciones.filter((x) => x.id !== o.id))} />
          </div>
        ))}
      <Boton variante="tonal" tam="c" icono="add" disabled={opciones.length >= MAX_OPCIONES} onClick={agregar}>
        Agregar opción
      </Boton>
    </section>
  );
}

function EditarServicio({ servicio, abierta, negocio, categorias, alCerrar }) {
  const avisar = useAvisos();
  const idCategorias = useId();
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
      categoria: servicio?.categoria ?? '',
      descripcion: servicio?.descripcion ?? '',
      foto: servicio?.foto ?? '',
      opciones: opcionesDe(servicio).map((o) => ({ ...o, precio: o.precio ?? '' })),
      variasOpciones: admiteVarias(servicio),
      activo: servicio?.activo !== false,
      mostrarDuracion: servicio?.mostrarDuracion !== false
    });
    setError(null);
    setConfirmar(false);
  }, [abierta, servicio]);

  if (!form) return null;

  const elegirFoto = async (archivo) => {
    try {
      const foto = await achicarImagen(archivo, { lado: 240, recortar: true, maximo: 58000 });
      setForm((f) => ({ ...f, foto }));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const guardar = async () => {
    if (!form.nombre.trim()) return setError('Escribí el nombre');
    const opciones = form.opciones.filter((o) => o.nombre.trim() || o.precio !== '').map((o) => ({ ...o, nombre: o.nombre.trim(), precio: leerPrecio(o.precio) }));
    if (opciones.some((o) => !o.nombre)) return setError('Poné el nombre de cada opción');
    // Con opciones, el precio es el de cada una.
    const valor = opciones.length ? null : leerPrecio(form.precio);
    if (valor === undefined || opciones.some((o) => o.precio === undefined)) return setError('El precio tiene que ser un número');
    setGuardando(true);
    try {
      await datos.guardarServicio(negocio.id, {
        ...(servicio ? { id: servicio.id } : { orden: Date.now() }),
        nombre: form.nombre.trim(),
        duracion: Number(form.duracion),
        precio: valor,
        categoria: form.categoria.trim(),
        descripcion: form.descripcion.trim(),
        foto: form.foto,
        opciones,
        variasOpciones: form.variasOpciones,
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
          <div className="foto-fila">
            <Miniatura foto={form.foto} icono={negocio.voc.icono} tam={88} />
            <ElegirImagen alElegir={elegirFoto}>{form.foto ? 'Cambiar foto' : 'Agregar foto'}</ElegirImagen>
            {form.foto && (
              <Boton variante="plano" tam="c" onClick={() => setForm({ ...form, foto: '' })}>
                Quitar
              </Boton>
            )}
          </div>
          <Campo etiqueta="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={60} />
          {form.opciones.length === 0 && (
            <div className="dos-columnas">
              <Duracion value={form.duracion} onChange={(e) => setForm({ ...form, duracion: e.target.value })} />
              <Campo etiqueta="Precio (opcional)" type="number" inputMode="numeric" min="0" icono="payments" value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} />
            </div>
          )}
          <Opciones opciones={form.opciones} duracion={Number(form.duracion)} alCambiar={(opciones) => setForm({ ...form, opciones })} />
          {form.opciones.length > 1 && (
            <Interruptor marcado={form.variasOpciones} alCambiar={(v) => setForm({ ...form, variasOpciones: v })} detalle={form.variasOpciones ? 'En un mismo turno: se suman los precios y los tiempos' : 'Elige una sola por turno'}>
              El cliente puede elegir varias
            </Interruptor>
          )}
          <Campo etiqueta="Descripción (opcional)" ayuda="Una línea con lo que incluye" value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} maxLength={160} />
          <Campo etiqueta="Categoría (opcional)" ayuda="Sirve para agruparlos en tu página" list={idCategorias} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} maxLength={40} />
          <datalist id={idCategorias}>
            {categorias.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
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

function detalleDe(s) {
  const opciones = opcionesDe(s);
  return opciones.length ? resumenDeOpciones(opciones) : [duracionTexto(s.duracion), s.precio && pesos(s.precio)].filter(Boolean).join(' · ');
}

function Sugeridos({ negocio, abierta, alCerrar }) {
  const avisar = useAvisos();
  const lista = SUGERIDOS[negocio.rubro] ?? SUGERIDOS.general;
  const tope = topeServicios(negocio) ?? Infinity;
  const [elegidos, setElegidos] = useState([]);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (abierta) setElegidos(lista.slice(0, tope).map((s) => s.nombre));
  }, [abierta]);

  const cargar = async () => {
    setGuardando(true);
    try {
      const orden = Date.now();
      const nuevos = lista.filter((s) => elegidos.includes(s.nombre));
      await Promise.all(nuevos.map((s, i) => datos.guardarServicio(negocio.id, { ...s, orden: orden + i, precio: null, activo: true, mostrarDuracion: true })));
      avisar('Listo. Entrá a cada uno para poner el precio y la foto.', { icono: 'check_circle' });
      alCerrar();
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={alCerrar}
      titulo="Empezar con sugeridos"
      subtitulo="Después cambiás nombres, tiempos y precios"
      acciones={
        <Boton cargando={guardando} disabled={!elegidos.length || elegidos.length > tope} onClick={cargar}>
          Cargar {elegidos.length}
        </Boton>
      }
    >
      <div className="formulario">
        {tope !== Infinity && <Aviso icono="info">El plan Básico trae hasta {tope}. Elegí cuáles.</Aviso>}
        {lista.map((s) => (
          <Interruptor
            key={s.nombre}
            marcado={elegidos.includes(s.nombre)}
            detalle={duracionTexto(s.duracion)}
            alCambiar={(si) => setElegidos((e) => (si ? [...e, s.nombre] : e.filter((x) => x !== s.nombre)))}
          >
            {s.nombre}
          </Interruptor>
        ))}
      </div>
    </Hoja>
  );
}

export default function Servicios() {
  const { negocio, catalogo } = useOutletContext();
  const voc = negocio.voc;
  const [elegido, setElegido] = useState(null);
  const [abierta, setAbierta] = useState(false);
  const [sugeridos, setSugeridos] = useState(false);
  const categorias = [...new Set(catalogo.servicios.map((s) => s.categoria).filter(Boolean))];
  const tope = topeServicios(negocio);
  const enPlan = new Set(serviciosEnPlan(negocio, catalogo.servicios).map((s) => s.id));
  const lleno = tope !== null && catalogo.servicios.filter((s) => s.activo !== false).length >= tope;
  const abrir = (s) => {
    setElegido(s);
    setAbierta(true);
  };

  return (
    <div className="pagina">
      <Encabezado titulo={voc.servicios} detalle="Lo que se puede reservar y cuánto dura">
        <Boton icono="add" disabled={lleno} onClick={() => abrir(null)}>
          Nuevo
        </Boton>
      </Encabezado>
      {lleno && (
        <SoloPro negocio={negocio} icono={voc.icono} titulo={`${voc.servicios} sin límite`}>
          El plan Básico trae hasta {tope}. Para sumar otro, ocultá uno que no uses o pasate al Pro.
        </SoloPro>
      )}
      {conRecargo(negocio, { precio: 100 }).precio > 100 && catalogo.servicios.length > 0 && (
        <Aviso icono="info">
          Estos son tus precios de siempre. El cliente los ve con un {RECARGO} % más, por las comisiones de Mercado Pago. Se cambia en <Link to="../negocio?ver=senas">Mi negocio › Señas</Link>.
        </Aviso>
      )}
      {catalogo.servicios.length === 0 ? (
        <Vacio icono={voc.icono} titulo={`Cargá el primer ${voc.servicio.toLowerCase()}`} accion={<Boton variante="tonal" icono="bolt" onClick={() => setSugeridos(true)}>Empezar con sugeridos</Boton>}>
          Te proponemos los más comunes de tu rubro, o creá el tuyo con «Nuevo».
        </Vacio>
      ) : (
        <ul className="lista-grupo">
          {catalogo.servicios.map((s) => {
            const quienes = catalogo.equipo.filter((p) => p.activo !== false && (!p.servicios?.length || p.servicios.includes(s.id)));
            return (
              <li key={s.id}>
                <button type="button" className="fila" onClick={() => abrir(s)}>
                  <Miniatura foto={s.foto} icono={voc.icono} tam={52} />
                  <span className="fila-texto">
                    <span className="t-titulo">
                      {s.nombre}
                      {s.activo === false ? (
                        <span className="insignia insignia-neutro con-margen">Oculto</span>
                      ) : (
                        !enPlan.has(s.id) && <span className="insignia insignia-espera con-margen">Fuera del plan Básico</span>
                      )}
                    </span>
                    <span className="t-chico apagado numeros">
                      {detalleDe(s)}
                      {s.categoria ? ` · ${s.categoria}` : ''} · {quienes.length ? quienes.map((p) => p.nombre).join(', ') : 'nadie lo hace'}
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
      <EditarServicio servicio={elegido} abierta={abierta} negocio={negocio} categorias={categorias} alCerrar={() => setAbierta(false)} />
      <Sugeridos negocio={negocio} abierta={sugeridos} alCerrar={() => setSugeridos(false)} />
    </div>
  );
}
