import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, BotonIcono, Campo, Chip, Hoja, Icono, Interruptor, Selector, Vacio, useAvisos } from '../ui/index.jsx';
import { Encabezado, PESTANAS_HORARIOS, Pestanas, Seccion } from './comun.jsx';
import { aMin, fechaCorta } from '../../../compartido/fechas.js';

const TIPOS = [
  { valor: 'Feriado', icono: 'event_busy' },
  { valor: 'Vacaciones', icono: 'beach_access' },
  { valor: 'Otro', icono: 'block' }
];

function NuevoBloqueo({ abierta, alCerrar, negocio, catalogo, proximos, hoy }) {
  const avisar = useAvisos();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierta) return;
    setForm({ tipo: 'Feriado', desde: hoy, hasta: hoy, personaId: '', todoElDia: true, horaDesde: '12:00', horaHasta: '14:00', motivo: '' });
    setError(null);
  }, [abierta, hoy]);

  if (!form) return null;

  const afectados = proximos.filter((t) => {
    if (t.estado !== 'confirmado' || t.fecha < form.desde || t.fecha > (form.hasta || form.desde)) return false;
    if (form.personaId && t.personaId !== form.personaId) return false;
    if (form.todoElDia) return true;
    return t.hora < aMin(form.horaHasta) && t.hora + t.duracion > aMin(form.horaDesde);
  });

  const guardar = async () => {
    const hasta = form.hasta || form.desde;
    if (!form.desde) return setError('Elegí la fecha');
    if (hasta < form.desde) return setError('La fecha final no puede ser anterior a la inicial');
    if (!form.todoElDia && aMin(form.horaDesde) >= aMin(form.horaHasta)) return setError('Revisá las horas');
    setGuardando(true);
    try {
      await datos.guardarBloqueo(negocio.id, {
        desde: form.desde,
        hasta,
        personaId: form.personaId || null,
        horaDesde: form.todoElDia ? null : form.horaDesde,
        horaHasta: form.todoElDia ? null : form.horaHasta,
        motivo: form.motivo.trim() || (form.tipo === 'Otro' ? 'Bloqueado' : form.tipo)
      });
      avisar('Bloqueo guardado. Esos horarios ya no se ofrecen.', { icono: 'check_circle' });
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
      titulo="Bloquear días u horas"
      subtitulo="Feriados, vacaciones o cualquier momento sin turnos"
      acciones={
        <>
          <Boton variante="plano" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton cargando={guardando} onClick={guardar}>
            Bloquear
          </Boton>
        </>
      }
    >
      <div className="formulario">
        <div className="chips">
          {TIPOS.map((t) => (
            <Chip key={t.valor} icono={t.icono} seleccionado={form.tipo === t.valor} onClick={() => setForm({ ...form, tipo: t.valor })}>
              {t.valor}
            </Chip>
          ))}
        </div>
        <div className="dos-columnas">
          <Campo etiqueta="Desde" type="date" value={form.desde} min={hoy} onChange={(e) => setForm({ ...form, desde: e.target.value, hasta: form.hasta < e.target.value ? e.target.value : form.hasta })} />
          <Campo etiqueta="Hasta" type="date" value={form.hasta} min={form.desde} onChange={(e) => setForm({ ...form, hasta: e.target.value })} />
        </div>
        <Selector etiqueta="Para quién" value={form.personaId} onChange={(e) => setForm({ ...form, personaId: e.target.value })}>
          <option value="">Todo el negocio</option>
          {catalogo.equipo.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </Selector>
        <Interruptor marcado={form.todoElDia} alCambiar={(v) => setForm({ ...form, todoElDia: v })}>
          Todo el día
        </Interruptor>
        {!form.todoElDia && (
          <div className="dos-columnas">
            <Campo etiqueta="Desde las" type="time" step="900" value={form.horaDesde} onChange={(e) => setForm({ ...form, horaDesde: e.target.value })} />
            <Campo etiqueta="Hasta las" type="time" step="900" value={form.horaHasta} onChange={(e) => setForm({ ...form, horaHasta: e.target.value })} />
          </div>
        )}
        <Campo etiqueta="Motivo (opcional)" value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} maxLength={80} />
        {afectados.length > 0 && (
          <Aviso tono="alerta">
            Ya hay {afectados.length} {afectados.length === 1 ? 'turno confirmado' : 'turnos confirmados'} en ese rango. El bloqueo no los cancela: revisalos en la agenda.
          </Aviso>
        )}
        {error && <Aviso tono="error">{error}</Aviso>}
      </div>
    </Hoja>
  );
}

export default function Bloqueos() {
  const { negocio, catalogo, proximos, ahora, base } = useOutletContext();
  const avisar = useAvisos();
  const [abierta, setAbierta] = useState(false);
  const [verPasados, setVerPasados] = useState(false);
  const ordenados = [...catalogo.bloqueos].sort((a, b) => a.desde.localeCompare(b.desde));
  const vigentes = ordenados.filter((b) => b.hasta >= ahora.fecha);
  const pasados = ordenados.filter((b) => b.hasta < ahora.fecha).reverse();

  const borrar = async (b) => {
    try {
      await datos.borrarBloqueo(negocio.id, b.id);
      avisar('Bloqueo borrado. Esos horarios vuelven a estar disponibles.', {
        accion: { texto: 'Deshacer', hacer: () => datos.guardarBloqueo(negocio.id, { ...b, id: undefined }) }
      });
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  const fila = (b) => {
    const persona = catalogo.equipo.find((p) => p.id === b.personaId);
    const icono = /vacacion/i.test(b.motivo) ? 'beach_access' : /feriado/i.test(b.motivo) ? 'event_busy' : 'block';
    const mismoDia = b.desde === b.hasta;
    return (
      <li key={b.id} className="fila">
        <span className="icono-redondo">
          <Icono n={icono} tam={22} />
        </span>
        <span className="fila-texto">
          <span className="t-titulo capitalizar">
            {mismoDia ? fechaCorta(b.desde) : `${fechaCorta(b.desde)} → ${fechaCorta(b.hasta)}`}
            {b.horaDesde ? ` · ${b.horaDesde} a ${b.horaHasta}` : ''}
          </span>
          <span className="t-chico apagado">
            {b.motivo || 'Bloqueado'} · {persona ? persona.nombre : 'Todo el negocio'}
          </span>
        </span>
        <BotonIcono icono="delete" etiqueta="Borrar bloqueo" onClick={() => borrar(b)} />
      </li>
    );
  };

  return (
    <div className="pagina">
      <Encabezado titulo="Horarios" detalle="Días u horas en los que no se puede reservar">
        <Boton icono="add" onClick={() => setAbierta(true)}>
          Bloquear
        </Boton>
      </Encabezado>
      <Pestanas base={base} opciones={PESTANAS_HORARIOS} />
      {vigentes.length === 0 ? (
        <Vacio icono="beach_access" titulo="No hay nada bloqueado" accion={<Boton variante="tonal" icono="add" onClick={() => setAbierta(true)}>Cargar feriado o vacaciones</Boton>}>
          Cargá feriados, vacaciones o un trámite y esos horarios dejan de ofrecerse.
        </Vacio>
      ) : (
        <ul className="lista-grupo">{vigentes.map(fila)}</ul>
      )}
      {pasados.length > 0 && (
        <Seccion
          accion={
            <Boton variante="plano" tam="c" iconoFin={verPasados ? 'keyboard_arrow_down' : 'chevron_right'} onClick={() => setVerPasados(!verPasados)}>
              {verPasados ? 'Ocultar pasados' : `Ver pasados (${pasados.length})`}
            </Boton>
          }
        >
          {verPasados && <ul className="lista-grupo atenuada">{pasados.map(fila)}</ul>}
        </Seccion>
      )}
      <NuevoBloqueo abierta={abierta} alCerrar={() => setAbierta(false)} negocio={negocio} catalogo={catalogo} proximos={proximos} hoy={ahora.fecha} />
    </div>
  );
}

