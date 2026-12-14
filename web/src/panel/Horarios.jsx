import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Avatar, Boton, BotonIcono, Icono, Interruptor, useAvisos } from '../ui/index.jsx';
import { Encabezado, PESTANAS_HORARIOS, Pestanas } from './comun.jsx';
import { PASO, validarHorario } from '../../../compartido/agenda.js';
import { DIAS, NOMBRES_DIA, aHora } from '../../../compartido/fechas.js';
import { HORARIO_BASE } from '../../../compartido/negocio.js';

const ORDEN = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
const HORAS = Array.from({ length: 1440 / PASO + 1 }, (_, i) => aHora(i * PASO));

function SelectHora({ valor, alCambiar, etiqueta }) {
  return (
    <select className="select-hora numeros" value={valor} aria-label={etiqueta} onChange={(e) => alCambiar(e.target.value)}>
      {HORAS.map((h) => (
        <option key={h} value={h}>
          {h}
        </option>
      ))}
    </select>
  );
}

export default function Horarios() {
  const { negocio, catalogo, base } = useOutletContext();
  const avisar = useAvisos();
  // "local" es el horario del negocio: el que hereda quien se suma al equipo.
  const [personaId, setPersonaId] = useState('local');
  const horarioLocal = negocio.horario ?? HORARIO_BASE;
  const persona = personaId === 'local' ? { id: 'local', nombre: 'el local', horario: horarioLocal } : catalogo.equipo.find((p) => p.id === personaId);
  const [borrador, setBorrador] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setBorrador(persona ? structuredClone(persona.horario ?? {}) : null);
    setError(null);
  }, [personaId]);

  const cambiado = useMemo(() => persona && borrador && JSON.stringify(borrador) !== JSON.stringify(persona.horario ?? {}), [borrador, persona]);

  if (!borrador) return null;

  const actualizar = (dia, rangos) => setBorrador({ ...borrador, [dia]: rangos });

  const guardar = async (todos = false) => {
    const problema = validarHorario(borrador);
    if (problema) return setError(problema);
    setError(null);
    setGuardando(true);
    try {
      const destino = todos ? catalogo.equipo : persona.id === 'local' ? [] : [persona];
      await Promise.all(destino.map((p) => datos.guardarHorario(negocio.id, p.id, borrador)));
      if (persona.id === 'local') await datos.guardarNegocio(negocio.id, { horario: borrador });
      avisar(todos ? 'Horario aplicado a todo el equipo' : `Horario de ${persona.nombre} guardado`, { icono: 'check_circle' });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const copiarDesde = (dia) => {
    const base = borrador[dia] ?? [];
    const nuevo = { ...borrador };
    ['lun', 'mar', 'mie', 'jue', 'vie'].forEach((d) => (nuevo[d] = structuredClone(base)));
    setBorrador(nuevo);
  };

  return (
    <div className="pagina">
      <Encabezado titulo="Horarios" detalle="El horario del local y el de cada uno. Los turnos se ofrecen según el de cada persona." />
      <Pestanas base={base} opciones={PESTANAS_HORARIOS} />

      <div className="personas-tira desplazable-x" role="tablist" aria-label="De quién es el horario">
          <button type="button" role="tab" aria-selected={personaId === 'local'} className="persona-tab" onClick={() => setPersonaId('local')}>
            <span className="avatar avatar-secondary" style={{ width: 32, height: 32 }}>
              <Icono n="storefront" tam={18} />
            </span>
            <span>Local</span>
          </button>
          {catalogo.equipo.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === personaId} className="persona-tab" onClick={() => setPersonaId(p.id)}>
              <Avatar nombre={p.nombre} foto={p.foto} tam={32} />
              <span>{p.nombre}</span>
            </button>
          ))}
      </div>

      <ul className="lista-grupo semana-horario">
        {ORDEN.map((dia) => {
          const rangos = borrador[dia] ?? [];
          const abierto = rangos.length > 0;
          return (
            <li key={dia} className={`dia-horario ${abierto ? '' : 'cerrado'}`}>
              <div className="dia-horario-cabeza">
                <Interruptor
                  marcado={abierto}
                  alCambiar={(v) => actualizar(dia, v ? [{ desde: '09:00', hasta: '18:00' }] : [])}
                >
                  <span className="t-titulo capitalizar">{NOMBRES_DIA[DIAS.indexOf(dia)]}</span>
                </Interruptor>
              </div>
              {abierto ? (
                <div className="rangos">
                  {rangos.map((r, i) => (
                    <div key={i} className="rango">
                      <SelectHora valor={r.desde} etiqueta="Desde" alCambiar={(v) => actualizar(dia, rangos.map((x, j) => (j === i ? { ...x, desde: v } : x)))} />
                      <span className="apagado">a</span>
                      <SelectHora valor={r.hasta} etiqueta="Hasta" alCambiar={(v) => actualizar(dia, rangos.map((x, j) => (j === i ? { ...x, hasta: v } : x)))} />
                      <BotonIcono icono="close" etiqueta="Quitar franja" onClick={() => actualizar(dia, rangos.filter((_, j) => j !== i))} />
                    </div>
                  ))}
                  <div className="rango-acciones">
                    {rangos.length < 3 && (
                      <Boton variante="plano" tam="c" icono="add" onClick={() => actualizar(dia, [...rangos, { desde: '16:00', hasta: '20:00' }])}>
                        Franja
                      </Boton>
                    )}
                    {dia === 'lun' && (
                      <Boton variante="plano" tam="c" icono="content_copy" onClick={() => copiarDesde('lun')}>
                        Copiar a días hábiles
                      </Boton>
                    )}
                  </div>
                </div>
              ) : (
                <p className="t-chico apagado dia-cerrado">Cerrado</p>
              )}
            </li>
          );
        })}
      </ul>

      {error && <Aviso tono="error">{error}</Aviso>}

      <div className={`barra-guardar ${cambiado ? 'visible' : ''}`}>
        <span className="t-cuerpo">Cambios sin guardar</span>
        <div className="barra-guardar-acciones">
          {catalogo.equipo.length > 0 && (
            <Boton variante="plano" disabled={guardando} onClick={() => guardar(true)}>
              Aplicar a todos
            </Boton>
          )}
          <Boton cargando={guardando} onClick={() => guardar(false)}>
            Guardar
          </Boton>
        </div>
      </div>
    </div>
  );
}
