import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Avatar, Boton, Campo, Chip, Hoja, Icono, Interruptor, Vacio, useAvisos } from '../ui/index.jsx';
import { Encabezado } from './comun.jsx';
import { achicarImagen } from '../imagen.js';
import { HORARIO_BASE } from '../../../compartido/negocio.js';
import { topeEquipo } from '../../../compartido/planes.js';
import { SoloPro } from './Plan.jsx';

function EditarPersona({ persona, abierta, negocio, servicios, alCerrar, proximos }) {
  const voc = negocio.voc;
  const avisar = useAvisos();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setForm({ nombre: persona?.nombre ?? '', activo: persona?.activo !== false, servicios: persona?.servicios ?? [], foto: persona?.foto ?? '' });
    setError(null);
    setConfirmarBorrado(false);
  }, [abierta, persona]);

  if (!form) return null;
  const todos = form.servicios.length === 0;
  const pendientes = persona ? proximos.filter((t) => t.personaId === persona.id && t.estado === 'confirmado').length : 0;

  const alternar = (id) => {
    const base = todos ? servicios.map((s) => s.id) : form.servicios;
    const lista = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    setForm({ ...form, servicios: lista.length === servicios.length ? [] : lista });
  };

  const elegirFoto = async (ev) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = '';
    if (!archivo) return;
    try {
      const foto = await achicarImagen(archivo, { lado: 192, recortar: true, maximo: 100000 });
      setForm((f) => ({ ...f, foto }));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const guardar = async () => {
    if (!form.nombre.trim()) return setError('Escribí el nombre');
    if (!todos && form.servicios.length === 0) return setError(`Elegí al menos un ${voc.servicio.toLowerCase()}`);
    setGuardando(true);
    try {
      await datos.guardarPersona(negocio.id, {
        ...(persona ? { id: persona.id } : { horario: negocio.horario ?? HORARIO_BASE, orden: Date.now() }),
        foto: form.foto,
        nombre: form.nombre.trim(),
        activo: form.activo,
        servicios: form.servicios
      });
      avisar(persona ? 'Cambios guardados' : `${form.nombre.trim()} se sumó al equipo`, { icono: 'check_circle' });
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
      await datos.borrarPersona(negocio.id, persona.id);
      avisar(`${persona.nombre} ya no está en el equipo`);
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
      titulo={persona ? persona.nombre : `Sumar ${voc.persona.toLowerCase()}`}
      acciones={
        confirmarBorrado ? (
          <>
            <Boton variante="plano" onClick={() => setConfirmarBorrado(false)}>
              Volver
            </Boton>
            <Boton variante="peligro" cargando={guardando} onClick={borrar}>
              Sí, sacar del equipo
            </Boton>
          </>
        ) : (
          <>
            {persona && (
              <Boton variante="plano" className="empujar-izq" icono="delete" onClick={() => setConfirmarBorrado(true)}>
                Sacar
              </Boton>
            )}
            <Boton cargando={guardando} onClick={guardar}>
              Guardar
            </Boton>
          </>
        )
      }
    >
      {confirmarBorrado ? (
        <div className="formulario">
          <p className="t-cuerpo">Los turnos que ya tiene quedan en la agenda, pero no va a aparecer más para reservar.</p>
          {pendientes > 0 && (
            <Aviso tono="alerta">
              Tiene {pendientes} {pendientes === 1 ? 'turno confirmado' : 'turnos confirmados'} por delante. Reprogramalos o cancelalos desde la agenda.
            </Aviso>
          )}
          <p className="t-chico apagado">Si solo se toma unos días, mejor cargá un bloqueo o pausalo.</p>
        </div>
      ) : (
        <div className="formulario">
          <div className="foto-fila">
            <Avatar nombre={form.nombre} foto={form.foto} tam={72} />
            <label className="boton boton-tonal boton-c selector-archivo">
              <Icono n="photo_camera" tam={18} />
              <span>{form.foto ? 'Cambiar foto' : 'Sumar foto (opcional)'}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={elegirFoto} />
            </label>
            {form.foto && (
              <Boton variante="plano" tam="c" onClick={() => setForm({ ...form, foto: '' })}>
                Quitar
              </Boton>
            )}
          </div>
          <Campo etiqueta="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} maxLength={60} />
          <Interruptor marcado={form.activo} alCambiar={(v) => setForm({ ...form, activo: v })} detalle={form.activo ? 'Aparece en la página de reservas' : 'Pausado: no recibe reservas nuevas'}>
            Recibe turnos
          </Interruptor>
          <div>
            <p className="t-titulo">{voc.servicios} que hace</p>
            <p className="t-chico apagado">{todos ? 'Todos. Tocá uno para sacarlo.' : `${form.servicios.length} de ${servicios.length}`}</p>
          </div>
          <div className="chips">
            {servicios.map((s) => (
              <Chip key={s.id} seleccionado={todos || form.servicios.includes(s.id)} onClick={() => alternar(s.id)}>
                {s.nombre}
              </Chip>
            ))}
          </div>
          {!persona && <p className="t-chico apagado">Arranca con el horario del negocio. Lo cambiás en Horarios.</p>}
          {error && <Aviso tono="error">{error}</Aviso>}
        </div>
      )}
    </Hoja>
  );
}

export default function Equipo() {
  const { negocio, catalogo, proximos } = useOutletContext();
  const voc = negocio.voc;
  const [elegido, setElegido] = useState(null);
  const [abierta, setAbierta] = useState(false);
  const servicios = catalogo.servicios;
  const tope = topeEquipo(negocio);
  const lleno = tope !== null && catalogo.equipo.length >= tope;

  const abrir = (p) => {
    setElegido(p);
    setAbierta(true);
  };

  return (
    <div className="pagina">
      <Encabezado titulo="Equipo" detalle={`${voc.personas} que atienden y qué hace cada uno`}>
        <Boton icono="person_add" disabled={lleno} onClick={() => abrir(null)}>
          Sumar
        </Boton>
      </Encabezado>
      {lleno && (
        <SoloPro negocio={negocio} icono="group_add" titulo="Equipo sin límite">
          El plan Básico tiene lugar para {tope} personas. Con el Pro sumás a todos los que atienden.
        </SoloPro>
      )}
      {catalogo.equipo.length === 0 ? (
        <Vacio icono="group" titulo="Todavía no hay nadie en el equipo" accion={<Boton variante="tonal" icono="person_add" onClick={() => abrir(null)}>Sumar {voc.persona.toLowerCase()}</Boton>} />
      ) : (
        <ul className="lista-grupo">
          {catalogo.equipo.map((p) => {
            const hoy = proximos.filter((t) => t.personaId === p.id && t.estado === 'confirmado').length;
            return (
              <li key={p.id}>
                <button type="button" className="fila" onClick={() => abrir(p)}>
                  <Avatar nombre={p.nombre} foto={p.foto} tam={44} />
                  <span className="fila-texto">
                    <span className="t-titulo">
                      {p.nombre}
                      {p.activo === false && <span className="insignia insignia-neutro con-margen">Pausado</span>}
                    </span>
                    <span className="t-chico apagado">
                      {p.servicios?.length ? p.servicios.map((id) => servicios.find((s) => s.id === id)?.nombre).filter(Boolean).join(', ') : `Todos los ${voc.servicios.toLowerCase()}`}
                    </span>
                  </span>
                  <span className="fila-fin t-chico numeros">
                    <span className="solo-ancho">{hoy} por delante</span>
                    <Icono n="edit" tam={20} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <EditarPersona persona={elegido} abierta={abierta} negocio={negocio} servicios={servicios} proximos={proximos} alCerrar={() => setAbierta(false)} />
    </div>
  );
}
