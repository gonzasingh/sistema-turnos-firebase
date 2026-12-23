import { useModoNegocio } from '../modo.js';
import { Boton, BotonModo, Icono, Logo } from '../ui/index.jsx';
import { estaBloqueado } from '../../../compartido/agenda.js';
import { DIAS, NOMBRES_DIA, aHora, aMin, diaSemana, sumarDias } from '../../../compartido/fechas.js';
import { linkWhatsApp } from '../../../compartido/telefono.js';
import { linkAlMapa } from '../formato.js';

const ORDEN = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
const nombreDia = (dia) => NOMBRES_DIA[DIAS.indexOf(dia)];
const franjas = (rangos) => (rangos?.length ? rangos.map((r) => `${r.desde} a ${r.hasta}`).join(' y ') : 'Cerrado');

// Abierto o cerrado según el horario del local y los feriados que valen para todos.
export function estadoDelLocal(horario, bloqueos, ahora) {
  if (!horario || !Object.values(horario).some((r) => r?.length)) return null;
  const generales = bloqueos.filter((b) => !b.personaId);
  const abierto = (horario[DIAS[diaSemana(ahora.fecha)]] ?? []).find((r) => aMin(r.desde) <= ahora.min && aMin(r.hasta) > ahora.min);
  if (abierto && !estaBloqueado(generales, null, ahora.fecha, ahora.min, ahora.min + 1)) return { abierto: true, texto: `Abierto hasta las ${abierto.hasta}` };
  for (let i = 0; i < 8; i++) {
    const fecha = sumarDias(ahora.fecha, i);
    const proximo = (horario[DIAS[diaSemana(fecha)]] ?? []).find((r) => (i > 0 || aMin(r.desde) > ahora.min) && !estaBloqueado(generales, null, fecha, aMin(r.desde), aMin(r.desde) + 1));
    if (proximo) return { abierto: false, texto: `Cerrado, abre ${i === 0 ? 'hoy' : i === 1 ? 'mañana' : `el ${NOMBRES_DIA[diaSemana(fecha)]}`} a las ${aHora(aMin(proximo.desde))}` };
  }
  return { abierto: false, texto: 'Cerrado por ahora' };
}

function agruparDias(horario) {
  const grupos = [];
  for (const dia of ORDEN) {
    const texto = franjas(horario[dia]);
    const ultimo = grupos.at(-1);
    if (ultimo?.texto === texto) ultimo.hasta = dia;
    else grupos.push({ desde: dia, hasta: dia, texto });
  }
  return grupos;
}

export function Portada({ negocio, estado }) {
  const { modo, alternar } = useModoNegocio();
  const numero = negocio.whatsapp?.numero?.replace(/\D/g, '');
  const foto = negocio.portada?.startsWith('data:image/') ? negocio.portada : null;
  return (
    <header className={`ficha-local ${foto ? 'con-portada' : ''}`}>
      {foto && <img className="ficha-local-portada" src={foto} alt="" />}
      <div className={`ficha-local-modo ${foto ? 'sobre-foto' : ''}`}>
        <BotonModo modo={modo} alCambiar={alternar} />
      </div>
      <div className="ficha-local-cuerpo vidrio">
        <Logo negocio={negocio} className="ficha-local-logo" />
        <div className="ficha-local-textos">
          <h1 className="t-titular">{negocio.nombre}</h1>
          {estado && (
            <p className={`estado-local ${estado.abierto ? 'abierto' : ''}`}>
              <span aria-hidden="true" />
              {estado.texto}
            </p>
          )}
          {negocio.descripcion && <p className="t-cuerpo ficha-local-descripcion">{negocio.descripcion}</p>}
        </div>
        <div className="ficha-local-acciones">
          {numero && (
            <Boton como="a" variante="tonal" tam="c" icono="chat" href={linkWhatsApp(numero)} target="_blank" rel="noreferrer">
              Escribinos
            </Boton>
          )}
          {negocio.direccion && (
            <Boton como="a" variante="borde" tam="c" icono="directions" {...linkAlMapa(negocio.direccion)}>
              Cómo llegar
            </Boton>
          )}
          {negocio.instagram && (
            <Boton como="a" variante="borde" tam="c" icono="photo_camera" href={`https://www.instagram.com/${negocio.instagram}/`} target="_blank" rel="noreferrer">
              Instagram
            </Boton>
          )}
        </div>
      </div>
    </header>
  );
}

export function DatosDelLocal({ negocio, hoy }) {
  const horario = negocio.horario && Object.values(negocio.horario).some((r) => r?.length) ? negocio.horario : null;
  if (!horario && !negocio.direccion) return null;
  const diaHoy = ORDEN.indexOf(DIAS[diaSemana(hoy)]);
  return (
    <section className="datos-local" aria-label="Dónde y cuándo">
      {negocio.direccion && (
        <p className="datos-local-linea">
          <Icono n="location_on" tam={20} />
          <span>{negocio.direccion}</span>
        </p>
      )}
      {horario && (
        <div className="datos-local-linea">
          <Icono n="schedule" tam={20} />
          <dl>
            {agruparDias(horario).map((g) => {
              const esHoy = ORDEN.indexOf(g.desde) <= diaHoy && diaHoy <= ORDEN.indexOf(g.hasta);
              return (
                <div key={g.desde} className={esHoy ? 'es-hoy' : ''}>
                  <dt>{g.desde === g.hasta ? nombreDia(g.desde) : `${nombreDia(g.desde)} a ${nombreDia(g.hasta)}`}</dt>
                  <dd className="numeros">{g.texto}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </section>
  );
}
