import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ID_EJEMPLO, enlace } from '../ejemplo.js';
import Barra from '../marca/Barra.jsx';
import Marca from '../marca/Marca.jsx';
import { CONTACTO, linkContacto } from '../marca/contacto.js';
import { useMarca } from '../marca/tema.js';
import { Aviso, Boton, Campo, Chip, Icono, Interruptor, Segmentado, Selector } from '../ui/index.jsx';
import Saturno from './Saturno.jsx';
import { pedirTurnero } from './pedir.js';
import saturnoDeDia from './objetos/saturno-dia.webp';
import saturnoDeNoche from './objetos/saturno-noche.webp';
import { duracionTexto } from '../../../compartido/fechas.js';
import { armarMensaje } from '../../../compartido/mensajes.js';
import { DIAS_PRUEBA, PLANES, precioTexto } from '../../../compartido/planes.js';
import { SUGERIDOS } from '../../../compartido/sugeridos.js';
import { normalizarTelefono, telefonoLegible } from '../../../compartido/telefono.js';
import { RUBROS } from '../../../compartido/vocabulario.js';
import './home.css';

const capturas = import.meta.glob('./capturas/*.webp', { eager: true, import: 'default' });
const captura = (nombre, modo) => capturas[`./capturas/${nombre}-${modo}.webp`];

const VISTAS = [
  { valor: 'agenda', texto: 'Agenda', titulo: 'Cada persona en su columna', detalle: 'Mirás el día, la semana o el mes. Los turnos nuevos aparecen solos, sin recargar.' },
  { valor: 'caja', texto: 'Caja', titulo: 'Cuánto entró y cuánto queda', detalle: 'Cobrás cada turno, cargás los gastos y ves la comisión de cada uno.' },
  { valor: 'reportes', texto: 'Reportes', titulo: 'Qué rinde y qué no', detalle: 'Con el plan Pro: los servicios más pedidos, las horas pico y los clientes que dejaron de venir.' },
  { valor: 'inicio', texto: 'Inicio', titulo: 'El día de un vistazo', detalle: 'Quién sigue, cuántos faltan y qué quedó pendiente.' }
];

const INCLUYE = [
  {
    icono: 'storefront',
    titulo: 'Tu página de reservas',
    lista: ['Link propio y cartel con QR para imprimir', 'Logo, portada y colores de tu marca', 'Foto, precio y duración de cada servicio', 'Muestra si estás abierto y cómo llegar']
  },
  {
    icono: 'event_available',
    titulo: 'Turnos que se manejan solos',
    lista: ['Reservan a cualquier hora, sin instalar nada', 'Cambian o cancelan hasta el plazo que pongas', 'Cada persona con su horario y sus servicios', 'Feriados, vacaciones y horas bloqueadas']
  },
  {
    icono: 'group',
    titulo: 'Tus clientes, en orden',
    lista: ['Historial, notas y cuánto gastó cada uno', 'Quién falta seguido y quién no volvió', 'Escribirles por WhatsApp con un toque', 'Lista completa para descargar']
  },
  {
    icono: 'point_of_sale',
    titulo: 'Las cuentas claras',
    lista: ['Efectivo, transferencia, Mercado Pago y tarjeta', 'Gastos y otros ingresos', 'Comisión por profesional', 'Reportes de 7, 30 y 90 días'],
    pro: ['Comisión por profesional', 'Reportes de 7, 30 y 90 días']
  }
];

const PREGUNTAS = [
  ['¿Mis clientes tienen que instalar algo?', 'No. Abren tu link en el celular o en la compu, eligen el horario y dejan su nombre y su WhatsApp. Tampoco se crean una cuenta.'],
  ['¿Tengo que conectar mi WhatsApp?', 'No es obligatorio. Las reservas funcionan igual. Si lo conectás, las confirmaciones salen desde tu número. Con el plan Pro también salen los recordatorios solos, y un asistente con Gemini contesta el chat: busca horarios, reserva, cambia y cancela turnos, y te pasa lo que no sabe.'],
  ['¿WhatsApp me puede bloquear el número?', 'Con código QR los avisos salen por WhatsApp Web, que no es la vía oficial, y Meta a veces bloquea números que mandan muchos mensajes. Por eso cada aviso se apaga por separado. Si querés evitarlo, conectá la API oficial de WhatsApp Business desde el panel.'],
  ['¿Cómo funciona el asistente de WhatsApp?', 'Usa Gemini, la inteligencia artificial de Google, con una clave de tu cuenta. Conoce tus servicios, precios y horarios libres, y reserva con las mismas reglas que tu página. Si algo no lo sabe, te avisa y deja de contestar esa charla hasta que se la devuelvas. Lo probás en el panel antes de prenderlo.'],
  ['¿Sirve si somos varios?', 'Sí. Cargás a cada persona con su foto, sus días y lo que hace. Tu cliente elige con quién, o deja que el turnero le asigne a quien esté libre.'],
  ['¿Otro negocio puede ver mis datos?', 'No. Cada dueño entra con su usuario y ve solamente su agenda, sus clientes y su caja.'],
  ['¿Qué pasa cuando termina la prueba?', 'Te escribimos para que elijas el Básico o el Pro. Si no seguís, pausamos tu página de reservas. No se borra nada: si volvés, queda como estaba. Si preferís que borremos todo, nos lo pedís.'],
  ['¿Puedo ver los turnos en Google Calendar?', 'Sí. En la Agenda tocás Google Calendar y lo sumás con un toque. Aparece cada turno con el servicio, quién atiende y el WhatsApp del cliente. Google lo actualiza solo, cada algunas horas. Quien reserva también puede agregar su turno a su calendario.'],
  ['¿Puedo cambiar de plan?', 'Sí, cuando quieras. Si pasás al Básico no se borra nada: lo del Pro queda guardado y vuelve si cambiás otra vez.']
];

const PLANES_HOME = [
  {
    id: 'prueba',
    nombre: 'Prueba gratis',
    lema: 'Para conocerlo sin pagar nada',
    precio: '$0',
    periodo: `por ${DIAS_PRUEBA} días`,
    boton: 'Quiero mi turnero',
    lista: [`Todo lo del plan Pro durante ${DIAS_PRUEBA} días`, 'Sin tarjeta', 'Te armamos el turnero con tus datos', 'Al terminar elegís Básico o Pro, o lo dejás']
  },
  {
    id: 'basico',
    lema: 'Para trabajar solo o con poca gente',
    boton: 'Elegir plan básico',
    lista: [
      `Hasta ${PLANES.basico.turnosMes} turnos por mes`,
      `Hasta ${PLANES.basico.servicios} servicios`,
      'Página de reserva con tu link, tu logo y cartel QR',
      'Gestión de clientes básica',
      'Cancelación y reprogramación online',
      'Integración con Google Calendar'
    ]
  },
  {
    id: 'pro',
    lema: 'Para equipos que no quieren perder turnos',
    destacado: 'Recomendado',
    boton: 'Elegir plan Pro',
    lista: [
      'Todo lo de la opción básica',
      'Turnos ilimitados',
      'Servicios ilimitados con foto, precio y duración',
      'Equipo sin límite',
      'Gestión de agenda, clientes y caja',
      'Recordatorios automáticos dos horas antes',
      'Asistente con inteligencia artificial que reserva, cambia y cancela por WhatsApp',
      'Comisión por profesional',
      'API oficial de WhatsApp Business (opcional)'
    ]
  }
];

const NEGOCIO_MUESTRA = { nombre: 'Estudio Cometa', direccion: 'Calle de Ejemplo 123', whatsapp: { via: 'web' } };
const TURNO_MUESTRA = { cliente: { nombre: 'Lucía' }, fecha: '2027-03-18', hora: 16 * 60 + 30, servicioNombre: 'Corte', personaNombre: 'Vera' };
const CHAT = [
  { tipo: 'confirmacion', texto: 'Confirmación', detalle: 'Apenas reserva', cuando: 'Lunes, 11:02' },
  { tipo: 'recordatorio24', texto: 'Recordatorio del día anterior', detalle: 'Con el link para cambiarlo', cuando: 'Miércoles, 16:30' },
  { tipo: 'recordatorio2', texto: 'Recordatorio en el día', detalle: 'Dos horas antes', cuando: 'Jueves, 14:30' }
];

function Muestra({ modo }) {
  const [valor, setValor] = useState('agenda');
  const vista = VISTAS.find((v) => v.valor === valor);
  return (
    <section className="muestra" id="incluye">
      <div className="muestra-cabeza">
        <h2 className="titulo-seccion">Un link para ellos, un panel para vos</h2>
        <Segmentado etiqueta="Qué parte del panel ver" opciones={VISTAS} valor={valor} alCambiar={setValor} />
      </div>
      <div className="muestra-escena">
        <div className="muestra-panel">
          {VISTAS.map((v) => (
            <img key={v.valor} src={captura(v.valor, modo)} width="1920" height="1200" loading="lazy" decoding="async" data-visible={v.valor === valor || undefined} alt={v.valor === valor ? `${v.texto} del panel de un negocio de ejemplo` : ''} />
          ))}
        </div>
        <div className="muestra-celular">
          <img src={captura('reserva', modo)} width="780" height="1600" loading="lazy" decoding="async" alt="Página de reservas de un negocio de ejemplo en el celular" />
        </div>
      </div>
      <div className="muestra-pie" aria-live="polite">
        <p className="t-titulo-g">{vista.titulo}</p>
        <p className="texto-suave">{vista.detalle}</p>
        <a className="enlace-flecha" href={enlace(`/${ID_EJEMPLO}/panel`)}>
          Tocar el panel de ejemplo
          <Icono n="arrow_forward" tam={20} />
        </a>
      </div>
    </section>
  );
}

function Incluye({ modo }) {
  return (
    <section className="incluye">
      <div className="incluye-fijo">
        <h2 className="titulo-seccion">Todo lo que trae tu turnero</h2>
        <p className="texto-suave">Lo cambiás vos desde el panel, en el celular o en la compu.</p>
        <div className="incluye-celular">
          <img src={captura('horario', modo)} width="780" height="1600" loading="lazy" decoding="async" alt="Horarios libres para elegir en la página de reservas" />
        </div>
      </div>
      <div className="incluye-lista">
        {INCLUYE.map((g, i) => (
          <div key={g.titulo} className={`incluye-grupo ${i ? '' : 'cielo'}`}>
            <span className="incluye-icono">
              <Icono n={g.icono} tam={28} />
            </span>
            <div>
              <h3 className="t-titulo-g">{g.titulo}</h3>
              <ul>
                {g.lista.map((x) => (
                  <li key={x}>
                    {x}
                    {g.pro?.includes(x) && <span className="insignia insignia-pro con-margen">Pro</span>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Avisos() {
  const [prendidos, setPrendidos] = useState({ confirmacion: true, recordatorio24: true, recordatorio2: true });
  const todos = Object.values(prendidos).some(Boolean);
  return (
    <section className="avisos-home cielo">
      <img className="avisos-saturno de-dia" src={saturnoDeDia} width="1400" height="900" loading="lazy" decoding="async" alt="" />
      <img className="avisos-saturno de-noche" src={saturnoDeNoche} width="1400" height="900" loading="lazy" decoding="async" alt="" />
      <div className="avisos-control">
        <h2 className="titulo-seccion">Vos decidís qué mensajes salen</h2>
        <p className="texto-suave">Cada aviso de WhatsApp se prende o se apaga, y lo escribís con tus palabras. Probalo acá. Los recordatorios automáticos vienen con el plan Pro.</p>
        <div className="avisos-interruptores">
          {CHAT.map((c) => (
            <Interruptor key={c.tipo} marcado={prendidos[c.tipo]} alCambiar={(si) => setPrendidos((p) => ({ ...p, [c.tipo]: si }))} detalle={c.detalle}>
              {c.texto}
            </Interruptor>
          ))}
        </div>
        <Boton variante="cristal" icono={todos ? 'notifications_off' : 'notifications_active'} onClick={() => setPrendidos({ confirmacion: !todos, recordatorio24: !todos, recordatorio2: !todos })}>
          {todos ? 'Apagar todos' : 'Prender todos'}
        </Boton>
      </div>
      <div className="chat" aria-label="Así le llegan a tu cliente">
        {CHAT.map((c) => {
          const { texto } = armarMensaje(c.tipo, { negocio: NEGOCIO_MUESTRA, turno: TURNO_MUESTRA, link: 'sa-turno.vercel.app/estudio-cometa', linkMapa: 'sa-turno.vercel.app/estudio-cometa/mapa', hoy: '2027-03-15' });
          return (
            <div key={c.tipo} className="chat-mensaje" data-visible={prendidos[c.tipo] || undefined} aria-hidden={!prendidos[c.tipo]}>
              <div>
                <p className="chat-cuando">{c.cuando}</p>
                <div className="chat-burbuja vidrio">
                  {texto.split('\n').map((linea, i) => (
                    <p key={i}>{linea ? linea.split(/\*([^*]+)\*/).map((parte, n) => (n % 2 ? <strong key={n}>{parte}</strong> : parte)) : ' '}</p>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
        <p className="chat-vacio" data-visible={!todos || undefined}>
          <span className="vidrio">No sale ningún mensaje. Las reservas entran igual.</span>
        </p>
      </div>
    </section>
  );
}

function Rubros({ rubro, alElegir, alPedir }) {
  return (
    <section className="rubros" id="rubros">
      <div className="rubros-cabeza">
        <h2 className="titulo-seccion">Arrancás con tu rubro ya armado</h2>
        <p>Elegí el tuyo. Los servicios vienen cargados con un tiempo sugerido y vos ponés los precios.</p>
      </div>
      <div className="rubros-chips" role="group" aria-label="Rubro">
        {Object.entries(RUBROS).map(([id, r]) => (
          <Chip key={id} seleccionado={rubro === id} icono={r.icono ?? 'add'} onClick={() => alElegir(id)}>
            {r.titulo}
          </Chip>
        ))}
      </div>
      <ul className="rubros-servicios" key={rubro}>
        {SUGERIDOS[rubro].map((s, i) => (
          <li key={s.nombre} style={{ '--d': `${Math.round(Math.sqrt(i) * 55)}ms`, '--minutos': s.duracion }}>
            <span>{s.nombre}</span>
            <span className="numeros">{duracionTexto(s.duracion)}</span>
          </li>
        ))}
      </ul>
      <Boton tam="g" iconoFin="arrow_forward" className="rubros-boton" onClick={alPedir}>
        {rubro === 'general' ? 'Contanos tu rubro' : `Quiero el de ${RUBROS[rubro].titulo.toLowerCase()}`}
      </Boton>
    </section>
  );
}

function Pasos() {
  const pasos = [
    ['Nos contás de tu negocio', 'Dejás tus datos en el formulario y te escribimos por WhatsApp.'],
    ['Te damos tu turnero', `Con tu link, tu usuario, los servicios de tu rubro ya cargados y ${DIAS_PRUEBA} días de prueba.`],
    ['Compartís el link', 'En Instagram, en WhatsApp o con el QR en la puerta del local.']
  ];
  return (
    <section className="pasos-home">
      <h2 className="titulo-seccion">Cómo se empieza</h2>
      <ol>
        {pasos.map(([titulo, detalle], i) => (
          <li key={titulo}>
            <span className="pasos-numero numeros" aria-hidden="true">
              {i + 1}
            </span>
            <h3 className="t-titulo-g">{titulo}</h3>
            <p className="texto-suave">{detalle}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Planes({ alElegir }) {
  return (
    <section className="planes" id="planes">
      <div className="planes-cabeza">
        <h2 className="titulo-seccion">Un precio fijo por mes</h2>
        <p className="texto-suave">Probalo {DIAS_PRUEBA} días sin pagar. Después elegís el plan que te sirva.</p>
      </div>
      <div className="planes-lista">
        {PLANES_HOME.map((p) => (
          <article key={p.id} className={`plan plan-${p.id} ${p.destacado ? 'plan-destacado cielo' : ''}`} aria-labelledby={`plan-${p.id}-nombre`}>
            {p.destacado && <span className="plan-marca">{p.destacado}</span>}
            <div className="plan-cabeza">
              <h3 id={`plan-${p.id}-nombre`} className="plan-nombre">
                {p.nombre ?? PLANES[p.id].nombre}
              </h3>
              <p className="texto-suave">{p.lema}</p>
            </div>
            <p className="plan-precio">
              <span className="numeros">{p.precio ?? precioTexto(PLANES[p.id].precio)}</span> <span className="plan-periodo">{p.periodo ?? 'por mes'}</span>
            </p>
            <Boton tam="g" variante={p.destacado ? 'blanco' : 'lleno'} onClick={() => alElegir(p.id === 'prueba' ? '' : p.id)}>
              {p.boton}
            </Boton>
            <div className="plan-incluye">
              <ul>
                {p.lista.map((x) => (
                  <li key={x}>
                    <Icono n="check" tam={20} />
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
      <p className="planes-nota texto-suave">Precios en pesos argentinos. Lo dejás cuando quieras.</p>
    </section>
  );
}

function Preguntas() {
  return (
    <section className="preguntas" id="preguntas">
      <h2 className="titulo-seccion">Preguntas frecuentes</h2>
      <div className="preguntas-lista">
        {PREGUNTAS.map(([pregunta, respuesta]) => (
          <details key={pregunta} name="preguntas">
            <summary>
              {pregunta}
              <Icono n="add" tam={24} />
            </summary>
            <p>{respuesta}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Pedir({ rubro, alElegirRubro, plan, alElegirPlan }) {
  const [form, setForm] = useState({ nombre: '', negocio: '', telefono: '', mensaje: '', sitio: '' });
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null);
  const gracias = useRef(null);
  const cambiar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  useEffect(() => {
    if (listo) gracias.current?.focus();
  }, [listo]);

  const enviar = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!form.nombre.trim()) e.nombre = 'Escribí tu nombre';
    if (!form.negocio.trim()) e.negocio = 'Escribí el nombre de tu negocio';
    if (!normalizarTelefono(form.telefono)) e.telefono = 'Revisá el número. Ejemplo: 11 2345 6789';
    setErrores(e);
    if (Object.keys(e).length) return;
    setError(null);
    setEnviando(true);
    try {
      await pedirTurnero({ ...form, nombre: form.nombre.trim(), negocio: form.negocio.trim(), telefono: normalizarTelefono(form.telefono), rubro, plan: plan || null });
      setListo({ nombre: form.nombre.trim().split(' ')[0], telefono: normalizarTelefono(form.telefono) });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className="pedir" id="pedir">
      <div className="pedir-texto">
        <h2 className="titulo-seccion">Pedí tu turnero</h2>
        <p className="texto-suave">Contanos lo básico y seguimos por WhatsApp. Arrancás con {DIAS_PRUEBA} días de prueba: no hace falta tarjeta ni crear una cuenta.</p>
      </div>
      {listo ? (
        <div className="pedir-listo" ref={gracias} tabIndex={-1}>
          <span className="pedir-sello">
            <Icono n="check" tam={36} />
          </span>
          <p className="t-titular">Listo, {listo.nombre}. Ya tenemos tu pedido</p>
          <p className="texto-suave">Te escribimos al {telefonoLegible(listo.telefono)}. Mientras tanto, podés probar el ejemplo.</p>
          <Boton como="a" variante="tonal" href={enlace(`/${ID_EJEMPLO}`)}>
            Probar el ejemplo
          </Boton>
        </div>
      ) : (
        <form className="formulario pedir-formulario" onSubmit={enviar} noValidate>
          <div className="dos-campos">
            <Campo etiqueta="Tu nombre" autoComplete="name" value={form.nombre} error={errores.nombre} onChange={cambiar('nombre')} maxLength={80} />
            <Campo etiqueta="Tu WhatsApp" type="tel" inputMode="tel" autoComplete="tel" value={form.telefono} error={errores.telefono} onChange={cambiar('telefono')} maxLength={30} />
          </div>
          <div className="dos-campos">
            <Campo etiqueta="Nombre del negocio" autoComplete="organization" value={form.negocio} error={errores.negocio} onChange={cambiar('negocio')} maxLength={80} />
            <Selector etiqueta="Rubro" value={rubro} onChange={(e) => alElegirRubro(e.target.value)}>
              {Object.entries(RUBROS).map(([id, r]) => (
                <option key={id} value={id}>
                  {r.titulo}
                </option>
              ))}
            </Selector>
          </div>
          <Selector etiqueta="Plan que te interesa" value={plan} onChange={(e) => alElegirPlan(e.target.value)}>
            <option value="">Lo decido después de la prueba</option>
            {Object.entries(PLANES).map(([id, p]) => (
              <option key={id} value={id}>
                {p.nombre}, {precioTexto(p.precio)} por mes
              </option>
            ))}
          </Selector>
          <Campo como="textarea" rows={3} etiqueta="Algo que quieras contarnos (opcional)" value={form.mensaje} onChange={cambiar('mensaje')} maxLength={300} />
          <label className="campo-trampa" aria-hidden="true">
            Sitio
            <input tabIndex={-1} autoComplete="off" value={form.sitio} onChange={cambiar('sitio')} />
          </label>
          {error && <Aviso tono="error">{error}</Aviso>}
          <Boton type="submit" tam="g" cargando={enviando}>
            Quiero mi turnero
          </Boton>
          <p className="t-chico texto-suave">
            Al enviarlo aceptás los <Link to="/terminos">términos</Link> y la <Link to="/privacidad">política de privacidad</Link>.
          </p>
        </form>
      )}
    </section>
  );
}

function Pie({ irA }) {
  const contacto = linkContacto('Hola, quiero consultar por Sa-Turno.') ?? (CONTACTO.email ? `mailto:${CONTACTO.email}` : null);
  return (
    <footer className="home-pie cielo">
      <div className="home-pie-marca">
        <Marca tam={34} />
        <p className="texto-suave">Turnos online para tu negocio.</p>
      </div>
      <nav aria-labelledby="pie-producto">
        <h2 id="pie-producto">Producto</h2>
        <a href="#incluye" onClick={irA('incluye')}>
          Qué trae
        </a>
        <a href="#planes" onClick={irA('planes')}>
          Planes
        </a>
        <a href={enlace(`/${ID_EJEMPLO}`)}>Probar el ejemplo</a>
        <a href="#preguntas" onClick={irA('preguntas')}>
          Preguntas frecuentes
        </a>
      </nav>
      <nav aria-labelledby="pie-cuenta">
        <h2 id="pie-cuenta">Cuenta</h2>
        <Link to="/ingresar">Ingresar</Link>
        <a href="#pedir" onClick={irA('pedir')}>
          Quiero mi turnero
        </a>
        {contacto ? (
          <a href={contacto} target="_blank" rel="noreferrer">
            Contacto
          </a>
        ) : (
          <a href="#pedir" onClick={irA('pedir')}>
            Contacto
          </a>
        )}
      </nav>
      <nav aria-labelledby="pie-legal">
        <h2 id="pie-legal">Legal</h2>
        <Link to="/terminos">Términos y condiciones</Link>
        <Link to="/privacidad">Privacidad</Link>
      </nav>
      <p className="pie-copia t-chico texto-suave">© {new Date().getFullYear()} Sa-Turno</p>
    </footer>
  );
}

export default function Home() {
  const [rubro, setRubro] = useState('barberia');
  const [plan, setPlan] = useState('');
  const location = useLocation();
  const [enCielo, setEnCielo] = useState(true);
  const [modo, alternarModo] = useMarca('Sa-Turno: turnos online para tu negocio');

  useEffect(() => {
    const mira = new IntersectionObserver(([x]) => setEnCielo(x.isIntersecting), { rootMargin: '-50px 0px -94% 0px' });
    mira.observe(document.querySelector('.hero-carta'));
    return () => mira.disconnect();
  }, []);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('pedir')) document.getElementById('pedir')?.scrollIntoView();
  }, []);

  const irA = (id) => (e) => {
    e?.preventDefault();
    const destino = document.getElementById(id);
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    destino?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
    if (id === 'pedir') destino?.querySelector('input')?.focus({ preventScroll: true });
  };

  return (
    <div className="home">
      <Barra
        como="a"
        href={enlace('/')}
        sobreCielo={enCielo}
        modo={modo}
        alCambiarModo={alternarModo}
        secciones={
          <nav className="home-secciones" aria-label="Secciones">
            <a href="#incluye" onClick={irA('incluye')}>
              Qué trae
            </a>
            <a href="#rubros" onClick={irA('rubros')}>
              Rubros
            </a>
            <a href="#planes" onClick={irA('planes')}>
              Planes
            </a>
            <a href="#preguntas" onClick={irA('preguntas')}>
              Preguntas
            </a>
          </nav>
        }
      >
        <Boton como={Link} variante="blanco" to="/ingresar">
          Ingresar
        </Boton>
      </Barra>

      <main>
        <Saturno modo={modo}>
          <div className="hero-texto">
            <h1>
              <span>Turnos online,</span> <span>sin dar vueltas</span>
            </h1>
            <p>Tus clientes reservan desde un link, a cualquier hora. Vos ves la agenda y la caja en un solo panel.</p>
            <div className="hero-acciones">
              <Boton tam="g" variante="fuego" iconoFin="arrow_forward" onClick={irA('pedir')}>
                Quiero mi turnero
              </Boton>
              <Boton como="a" tam="g" variante="cristal" href={enlace(`/${ID_EJEMPLO}`)}>
                <Icono n="play_arrow" lleno tam={16} />
                Probar el ejemplo
              </Boton>
            </div>
          </div>
        </Saturno>

        <Muestra modo={modo} />
        <Incluye modo={modo} />
        <Avisos />
        <Rubros rubro={rubro} alElegir={setRubro} alPedir={irA('pedir')} />
        <Pasos />
        <Planes alElegir={(id) => (setPlan(id), irA('pedir')())} />
        <Preguntas />
        <Pedir rubro={rubro} alElegirRubro={setRubro} plan={plan} alElegirPlan={setPlan} />
      </main>

      <Pie irA={irA} />
    </div>
  );
}
