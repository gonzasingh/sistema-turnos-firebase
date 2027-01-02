import { useCallback, useEffect, useMemo, useState } from 'react';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { pesos } from '../formato.js';
import { Aviso, Boton, Campo, Chip, Hoja, Selector, useAvisos } from '../ui/index.jsx';
import SelectorHorario from '../reservas/SelectorHorario.jsx';
import { personasPara } from '../../../compartido/agenda.js';
import { aHora, duracionTexto, fechaCorta } from '../../../compartido/fechas.js';
import { saleAviso } from '../../../compartido/mensajes.js';
import { normalizarTelefono } from '../../../compartido/telefono.js';
import { PUBLICOS, alternarOpcion, conOpciones, opcionesDe } from '../../../compartido/opciones.js';
import { serviciosALaVenta } from '../../../compartido/cobros.js';

export default function NuevoTurno({ abierta, alCerrar, negocio, catalogo, inicial }) {
  const voc = negocio.voc;
  const avisar = useAvisos();
  const servicios = serviciosALaVenta(negocio, catalogo.servicios);
  const [servicioId, setServicioId] = useState(servicios[0]?.id ?? '');
  const [opcionIds, setOpcionIds] = useState([]);
  const [personaId, setPersonaId] = useState('cualquiera');
  const [cuando, setCuando] = useState(null);
  const [cliente, setCliente] = useState({ nombre: '', telefono: '', extra: '' });
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setError(null);
    setErrores({});
    setCliente({ nombre: inicial?.nombre ?? '', telefono: inicial?.telefono ?? '', extra: '' });
    setPersonaId(inicial?.personaId ?? 'cualquiera');
    setCuando(inicial?.fecha ? { fecha: inicial.fecha, hora: inicial.hora ?? null } : null);
  }, [abierta, inicial]);

  const elegido = servicios.find((s) => s.id === servicioId);
  const opciones = opcionesDe(elegido);
  const servicio = useMemo(() => elegido && conOpciones(elegido, opcionIds), [elegido, opcionIds]);
  const personas = servicio ? personasPara(servicio, catalogo.equipo) : [];

  const elegirOpcion = (id) => {
    // La primera vez sigue la hora que se tocó en la agenda.
    if (opcionIds.length) setCuando((c) => (c ? { fecha: c.fecha, hora: null } : null));
    setOpcionIds(alternarOpcion(elegido, opcionIds, id));
  };

  const elegir = useCallback((v) => {
    setCuando(v);
    setError(v.perdido ? 'Ese horario se acaba de ocupar' : null);
  }, []);

  const guardar = async () => {
    const e = {};
    if (!cliente.nombre.trim()) e.nombre = 'Falta el nombre';
    if (!normalizarTelefono(cliente.telefono)) e.telefono = 'Revisá el número';
    if (negocio.campoExtra?.obligatorio && !cliente.extra.trim()) e.extra = 'Completalo';
    setErrores(e);
    if (Object.keys(e).length || cuando?.hora == null) return;
    setEnviando(true);
    setError(null);
    try {
      const r = await datos.reservar({
        negocioId: negocio.id,
        servicioId,
        opcionIds,
        personaId,
        fecha: cuando.fecha,
        hora: cuando.hora,
        cliente: { nombre: cliente.nombre.trim(), telefono: cliente.telefono, extra: cliente.extra.trim() }
      });
      avisar(`Turno cargado: ${r.cliente.nombre.split(' ')[0]} · ${fechaCorta(r.fecha)} ${aHora(r.hora)} con ${r.personaNombre}`, { icono: 'check_circle' });
      alCerrar(r);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      alCerrar={() => alCerrar(null)}
      titulo="Nuevo turno"
      subtitulo="Para reservas por teléfono o en persona"
      ancho="l"
      acciones={
        <>
          <Boton variante="plano" onClick={() => alCerrar(null)}>
            Cancelar
          </Boton>
          <Boton icono="event_available" disabled={!servicio || cuando?.hora == null} cargando={enviando} onClick={guardar}>
            {!servicio ? 'Elegí la opción' : cuando?.hora != null ? `Reservar ${fechaCorta(cuando.fecha)} ${aHora(cuando.hora)}` : 'Elegí un horario'}
          </Boton>
        </>
      }
    >
      <div className="formulario">
        <div className="dos-columnas">
          <Selector
            etiqueta={voc.servicio}
            value={servicioId}
            onChange={(e) => {
              setServicioId(e.target.value);
              setOpcionIds([]);
              setCuando((c) => (c ? { fecha: c.fecha, hora: null } : null));
            }}
          >
            {servicios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
                {opcionesDe(s).length ? '' : ` · ${duracionTexto(s.duracion)}`}
              </option>
            ))}
          </Selector>
          <Selector
            etiqueta={voc.persona}
            value={personaId}
            onChange={(e) => {
              setPersonaId(e.target.value);
              setCuando((c) => (c ? { fecha: c.fecha, hora: null } : null));
            }}
          >
            <option value="cualquiera">{voc.cualquiera}</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Selector>
        </div>
        {opciones.length > 0 && (
          <div className="grupo-opciones" role="group" aria-label={`Opciones de ${elegido.nombre}`}>
            {['', ...Object.keys(PUBLICOS)].map((para) => {
              const suyas = opciones.filter((o) => o.para === para);
              return (
                suyas.length > 0 && (
                  <div key={para} className="grupo-opciones">
                    <p className="t-chico apagado">{PUBLICOS[para] ?? 'Para todos'}</p>
                    <div className="chips">
                      {suyas.map((o) => (
                        <Chip key={o.id} seleccionado={opcionIds.includes(o.id)} onClick={() => elegirOpcion(o.id)}>
                          {o.precio ? `${o.nombre} · ${pesos(o.precio)}` : o.nombre}
                        </Chip>
                      ))}
                    </div>
                  </div>
                )
              );
            })}
            {servicio && <p className="t-chico numeros">{[duracionTexto(servicio.duracion), servicio.precio && pesos(servicio.precio)].filter(Boolean).join(' · ')}</p>}
          </div>
        )}
        {servicio && abierta && (
          <SelectorHorario key={`${servicioId}-${opcionIds}-${personaId}`} negocio={negocio} catalogo={catalogo} servicio={servicio} personaId={personaId} valor={cuando} alElegir={elegir} staff />
        )}
        <div className="dos-columnas">
          <Campo etiqueta="Nombre del cliente" value={cliente.nombre} error={errores.nombre} onChange={(e) => setCliente({ ...cliente, nombre: e.target.value })} />
          <Campo etiqueta="WhatsApp" type="tel" inputMode="tel" icono="call" value={cliente.telefono} error={errores.telefono} onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} />
        </div>
        {negocio.campoExtra && (
          <Campo etiqueta={negocio.campoExtra.etiqueta} value={cliente.extra} error={errores.extra} onChange={(e) => setCliente({ ...cliente, extra: e.target.value })} />
        )}
        {error && <Aviso tono="error">{error}</Aviso>}
        <p className="t-chico apagado">{saleAviso(negocio, 'confirmacion') ? 'Le llega la confirmación por WhatsApp como a cualquier reserva.' : 'No sale confirmación por WhatsApp: avisale vos el día y la hora.'}</p>
      </div>
    </Hoja>
  );
}
