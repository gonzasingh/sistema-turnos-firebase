import { useEffect, useState } from 'react';
import { datos } from '../datos/index.js';
import { Aviso, Boton, Icono } from '../ui/index.jsx';
import { linkContacto } from '../marca/contacto.js';
import { PLANES, mesDe, planDe, precioTexto, topeTurnosMes } from '../../../compartido/planes.js';
import { NOMBRES_MES, fechaLarga, sumarDias } from '../../../compartido/fechas.js';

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

// En el Básico, cuando el mes se acerca al tope de turnos.
export function UsoDelMes({ negocio, hoy }) {
  const tope = topeTurnosMes(negocio);
  const { desde, hasta } = mesDe(hoy);
  const [usados, setUsados] = useState(null);
  useEffect(() => {
    if (tope === null) return undefined;
    return datos.escucharTurnos(negocio.id, desde, sumarDias(hasta, -1), (t) => setUsados(t.filter((x) => x.estado !== 'cancelado').length), () => {});
  }, [negocio.id, tope, desde, hasta]);
  if (tope === null || usados === null || usados < tope * 0.8) return null;
  const mes = NOMBRES_MES[Number(hoy.slice(5, 7)) - 1];
  const accion = <Escribinos negocio={negocio} texto="Quiero pasarme al plan Pro." />;
  if (usados >= tope) {
    return (
      <Aviso tono="alerta" icono="event_busy" accion={accion}>
        Llegaste a los {tope} turnos de {mes} del plan Básico: ya no se pueden sacar más turnos para {mes}, ni online ni desde el panel. Con el Pro no hay tope.
      </Aviso>
    );
  }
  return (
    <Aviso icono="event_available" accion={accion}>
      Llevás {usados} de los {tope} turnos de {mes} del plan Básico.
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
