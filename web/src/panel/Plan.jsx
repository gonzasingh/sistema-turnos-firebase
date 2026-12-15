import { Aviso, Boton, Icono } from '../ui/index.jsx';
import { linkContacto } from '../marca/contacto.js';
import { PLANES, planDe, precioTexto } from '../../../compartido/planes.js';
import { fechaLarga } from '../../../compartido/fechas.js';

function fechaDe(ms) {
  const d = new Date(ms);
  return fechaLarga(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
}

function Escribinos({ negocio, texto, variante = 'tonal' }) {
  const link = linkContacto(`Hola, soy de ${negocio.nombre} (/${negocio.id}). ${texto}`);
  if (!link) return null;
  return (
    <Boton como="a" variante={variante} tam="c" icono="chat" href={link} target="_blank" rel="noreferrer">
      Escribinos
    </Boton>
  );
}

// Arriba de Inicio, solo mientras dura la prueba o cuando ya venció.
export function AvisoPlan({ negocio }) {
  const plan = planDe(negocio);
  if (!plan.prueba) return null;
  const pedir = linkContacto() ? '' : ' Pedilo por el mismo WhatsApp por el que te llegó el acceso.';
  if (plan.vencida) {
    return (
      <Aviso tono="alerta" icono="hourglass_disabled" accion={<Escribinos negocio={negocio} texto="Quiero elegir un plan." />}>
        Tu prueba terminó{plan.vence ? ` el ${fechaDe(plan.vence)}` : ''}. Para seguir usando Sa-Turno, elegí el plan Básico ({precioTexto(PLANES.basico.precio)}) o el Pro ({precioTexto(PLANES.pro.precio)}).{pedir}
      </Aviso>
    );
  }
  if (plan.dias === null) return null;
  return (
    <Aviso icono="hourglass_top" accion={plan.dias <= 7 ? <Escribinos negocio={negocio} texto="Quiero elegir un plan." /> : null}>
      {plan.dias === 1 ? 'Te queda 1 día de prueba' : `Te quedan ${plan.dias} días de prueba`}, con todo lo del plan Pro. Termina el {fechaDe(plan.vence)}.
    </Aviso>
  );
}

export function InsigniaPro() {
  return <span className="insignia insignia-pro con-margen">Pro</span>;
}

// Lo que se ve en lugar de una función que el plan Básico no trae.
export function SoloPro({ negocio, icono, titulo, children }) {
  const pedir = linkContacto() ? null : <p className="t-chico apagado">Pedí el cambio por el mismo WhatsApp por el que te llegó el acceso.</p>;
  return (
    <div className="solo-pro">
      <span className="solo-pro-icono">
        <Icono n={icono} tam={28} />
      </span>
      <div className="solo-pro-texto">
        <p className="t-titulo">
          {titulo}
          <InsigniaPro />
        </p>
        <p className="t-cuerpo apagado">{children}</p>
        {pedir}
      </div>
      <Escribinos negocio={negocio} texto="Quiero pasarme al plan Pro." />
    </div>
  );
}
