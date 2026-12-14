import { Icono } from '../ui/index.jsx';

export function Encabezado({ titulo, detalle, children }) {
  return (
    <header className="encabezado">
      <div className="encabezado-titulos">
        <h1 className="t-titular">{titulo}</h1>
        {detalle && <p className="t-cuerpo apagado">{detalle}</p>}
      </div>
      {children && <div className="encabezado-acciones">{children}</div>}
    </header>
  );
}

export const ESTADOS = {
  confirmado: { texto: 'Confirmado', clase: 'insignia-ok', icono: 'event_available' },
  completado: { texto: 'Asistió', clase: 'insignia-neutro', icono: 'task_alt' },
  ausente: { texto: 'No vino', clase: 'insignia-error', icono: 'person_off' },
  cancelado: { texto: 'Cancelado', clase: 'insignia-neutro', icono: 'event_busy' }
};

export function EstadoTurno({ estado }) {
  const e = ESTADOS[estado] ?? ESTADOS.confirmado;
  return (
    <span className={`insignia ${e.clase}`}>
      <Icono n={e.icono} tam={14} />
      {e.texto}
    </span>
  );
}

export const TONOS_PERSONA = ['primary', 'secondary', 'tertiary'];

export function tonoPersona(equipo, personaId) {
  const i = equipo.findIndex((p) => p.id === personaId);
  return TONOS_PERSONA[(i < 0 ? 0 : i) % TONOS_PERSONA.length];
}

export function Seccion({ titulo, children, accion }) {
  return (
    <section className="seccion">
      {(titulo || accion) && (
        <div className="seccion-cabecera">
          {titulo && <h2 className="t-titulo">{titulo}</h2>}
          {accion}
        </div>
      )}
      {children}
    </section>
  );
}
