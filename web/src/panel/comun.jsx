import { createContext, useContext } from 'react';
import { NavLink } from 'react-router-dom';
import { useModoNegocio } from '../modo.js';
import { BotonModo, Icono } from '../ui/index.jsx';

export const ContextoNovedades = createContext(null);

export function Campana() {
  const novedades = useContext(ContextoNovedades);
  if (!novedades) return null;
  const { cuantas, abrir } = novedades;
  return (
    <button type="button" className="campana" aria-label={cuantas ? `Notificaciones, ${cuantas} sin ver` : 'Notificaciones'} title="Notificaciones" onClick={abrir}>
      <Icono n="notifications" tam={20} />
      {cuantas > 0 && <span className="campana-cuenta numeros">{cuantas > 99 ? '99+' : cuantas}</span>}
    </button>
  );
}

export function ModoCabecera() {
  const { modo, alternar } = useModoNegocio();
  return <BotonModo modo={modo} alCambiar={alternar} className="modo-cabecera" />;
}

export function Encabezado({ titulo, detalle, conModo = true, children }) {
  return (
    <header className="encabezado">
      <div className="encabezado-titulos">
        <h1 className="t-titular">{titulo}</h1>
        {detalle && <p className="t-cuerpo apagado">{detalle}</p>}
      </div>
      <div className="encabezado-acciones">
        <Campana />
        {conModo && <ModoCabecera />}
        {children}
      </div>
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

const COBROS = { efectivo: 'en efectivo', transferencia: 'por transferencia', mercadopago: 'por Mercado Pago', tarjeta: 'con tarjeta' };
export const textoMedio = (medio) => COBROS[medio] ?? 'en caja';

export function InsigniaCobro({ turno }) {
  if (turno.estado !== 'confirmado' || !(turno.pago || turno.sena)) return null;
  return <span className="insignia insignia-neutro">{turno.pago ? 'Pagado' : 'Señado'}</span>;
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

export function Pestanas({ base, opciones }) {
  return (
    <nav className="pestanas desplazable-x">
      {opciones.map((o) => (
        <NavLink key={o.ruta} to={`${base}/${o.ruta}`} end className="pestana">
          {o.texto}
          {o.insignia > 0 && <span className="insignia insignia-error numeros">{o.insignia}</span>}
        </NavLink>
      ))}
    </nav>
  );
}

export const PESTANAS_HORARIOS = [
  { ruta: 'horarios', texto: 'Semana' },
  { ruta: 'bloqueos', texto: 'Feriados y bloqueos' }
];

export const pestanasWhatsApp = (fallidos, esperando = 0) => [
  { ruta: 'whatsapp', texto: 'Avisos y conexión' },
  { ruta: 'asistente', texto: 'Asistente' },
  { ruta: 'chats', texto: 'Chats', insignia: esperando },
  { ruta: 'mensajes', texto: 'Enviados', insignia: fallidos }
];

// Charlas que el asistente pasó a una persona y siguen sin respuesta.
export const esperandoRespuesta = (charlas) => charlas.filter((c) => c.atiende === 'persona' && (c.sinLeer ?? 0) > 0).length;

export function Tarjeta({ titulo, accion, className = '', children }) {
  return (
    <section className={`tarjeta ${className}`}>
      {(titulo || accion) && (
        <header className="tarjeta-cabeza">
          <h2 className="t-titulo">{titulo}</h2>
          {accion}
        </header>
      )}
      {children}
    </section>
  );
}

// Un mensaje de WhatsApp: el asterisco marca la negrita.
export function BurbujaChat({ de, texto, foto }) {
  return (
    <div className={`mensaje-wa mensaje-wa-${de}`}>
      {foto && <img src={foto} alt="" />}
      {texto &&
        texto.split('\n').map((linea, i) => (
          <p key={i}>{linea ? linea.split(/\*([^*]+)\*/).map((parte, n) => (n % 2 ? <strong key={n}>{parte}</strong> : parte)) : ' '}</p>
        ))}
    </div>
  );
}
