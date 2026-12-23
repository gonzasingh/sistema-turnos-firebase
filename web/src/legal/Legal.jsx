import { useLayoutEffect } from 'react';
import { Link } from 'react-router-dom';
import Barra from '../marca/Barra.jsx';
import { useMarca } from '../marca/tema.js';
import { CONTACTO, TITULAR, linkContacto } from '../marca/contacto.js';
import { DIAS_PRUEBA, PLANES, precioTexto } from '../../../compartido/planes.js';
import './legal.css';

const ACTUALIZADO = '23 de diciembre de 2026';

function Titular() {
  if (!TITULAR.nombre) return null;
  const partes = [TITULAR.cuit && `CUIT ${TITULAR.cuit}`, TITULAR.domicilio && `con domicilio en ${TITULAR.domicilio}`].filter(Boolean);
  return (
    <p>
      Sa-Turno es un servicio de {TITULAR.nombre}
      {partes.length ? `, ${partes.join(', ')}` : ''}.
    </p>
  );
}

function Contacto() {
  const whatsapp = linkContacto('Hola, te escribo por Sa-Turno.');
  if (!CONTACTO.email && !whatsapp) {
    return (
      <>
        por el <Link to="/?pedir">formulario de la página principal</Link>, contándonos qué necesitás
      </>
    );
  }
  return (
    <>
      {CONTACTO.email && (
        <>
          al correo <a href={`mailto:${CONTACTO.email}`}>{CONTACTO.email}</a>
        </>
      )}
      {CONTACTO.email && whatsapp && ' o '}
      {whatsapp && (
        <>
          por{' '}
          <a href={whatsapp} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        </>
      )}
    </>
  );
}

function Terminos() {
  return (
    <>
      <p className="legal-entrada">
        Estos términos explican cómo funciona Sa-Turno y qué puede esperar cada parte. Al pedir un turnero o usar el panel, los aceptás. Si solo sacás un turno en la página de un
        negocio, te importan sobre todo las partes sobre WhatsApp y la <Link to="/privacidad">política de privacidad</Link>.
      </p>

      <h2>1. Qué es Sa-Turno</h2>
      <p>
        Sa-Turno es un servicio para que los negocios que atienden con turno («el negocio») tengan una página de reservas propia y un panel para manejar su agenda, sus clientes y su
        caja. Quienes sacan un turno («los clientes») no necesitan crear una cuenta.
      </p>
      <Titular />

      <h2>2. El turnero y el acceso</h2>
      <ul>
        <li>El turnero lo creamos nosotros con los datos que nos das, y te damos un usuario y una clave para el panel.</li>
        <li>La clave es personal. Lo que se haga con ella cuenta como hecho por el negocio. Si creés que alguien más la conoce, pedinos una nueva.</li>
        <li>
          Lo que publicás tiene que ser cierto: servicios, precios, horarios y dirección. Las fotos y los logos tienen que ser tuyos o tenés que tener permiso para usarlos.
        </li>
      </ul>

      <h2>3. Prueba y planes</h2>
      <ul>
        <li>
          Todo turnero arranca con una prueba sin cargo de {DIAS_PRUEBA} días, con las funciones del plan Pro. No pedimos tarjeta.
        </li>
        <li>
          Al terminar la prueba elegís el plan Básico ({precioTexto(PLANES.basico.precio)} por mes) o el Pro ({precioTexto(PLANES.pro.precio)} por mes). Lo que trae cada uno está en
          la <Link to="/">página principal</Link>.
        </li>
        <li>
          El Básico tiene un tope de {PLANES.basico.turnosMes} turnos por mes y {PLANES.basico.servicios} servicios. Cuando un mes llega al tope, no se toman más turnos para ese mes, ni online ni desde el panel.
        </li>
        <li>Si no elegís un plan, pausamos la página de reservas. Pausar no borra tus datos.</li>
        <li>Los planes se pagan por mes adelantado, por el medio que acordemos. Si un mes queda sin pagar, podemos pausar el turnero hasta que se regularice.</li>
        <li>Si cambiamos los precios, te avisamos con al menos 30 días de anticipación. El precio nuevo rige desde el mes siguiente a ese aviso.</li>
        <li>Podés cambiar de plan cuando quieras. Si pasás al Básico no se borra nada: las funciones del Pro dejan de estar disponibles hasta que vuelvas.</li>
      </ul>

      <h2>4. Baja y arrepentimiento</h2>
      <ul>
        <li>Podés dejar el servicio cuando quieras, sin penalidad. El mes ya pagado no se devuelve y el turnero sigue andando hasta que termina.</li>
        <li>
          Si sos consumidor y contrataste a distancia, tenés 10 días corridos desde la contratación para arrepentirte, sin costo y sin dar explicaciones (artículo 34 de la Ley
          24.240). Pedilo <Contacto />.
        </li>
        <li>
          Antes de la baja podés descargar la lista de clientes desde el panel. Después borramos el turnero con sus turnos, clientes, caja y accesos, y eso no se puede deshacer.
        </li>
      </ul>

      <h2>5. WhatsApp</h2>
      <ul>
        <li>Los avisos y la reserva por chat salen desde el número de WhatsApp del negocio, que se vincula con un código QR como cualquier WhatsApp Web.</li>
        <li>
          WhatsApp Web no es la vía oficial de Meta para mandar mensajes automáticos. Meta puede limitar o bloquear un número, sobre todo si manda muchos mensajes o lo reportan.
          Sa-Turno no controla esas decisiones y no responde por ellas.
        </li>
        <li>Para bajar el riesgo, cada aviso se apaga desde el panel. Mandá solo los necesarios, y solo a personas que te dieron su número para eso.</li>
        <li>Los mensajes dependen de que WhatsApp funcione y de que el número siga vinculado. Si un aviso no sale, el turno vale igual.</li>
      </ul>

      <h2>6. Uso correcto</h2>
      <p>
        No se puede usar Sa-Turno para mandar publicidad o mensajes que la gente no pidió, publicar contenido ilegal, engañoso u ofensivo, cargar datos de personas sin su permiso,
        intentar entrar a turneros ajenos o a partes del sistema que no son tuyas, ni para entorpecer el servicio. Si pasa, podemos pausar o dar de baja el turnero.
      </p>

      <h2>7. Disponibilidad</h2>
      <p>
        Trabajamos para que Sa-Turno ande siempre, pero puede haber cortes por mantenimiento o por fallas de los proveedores (alojamiento, base de datos, WhatsApp) o de internet.
        Cuando podamos, avisamos antes.
      </p>

      <h2>8. Responsabilidad</h2>
      <ul>
        <li>Sa-Turno es una herramienta. El servicio que se reserva lo presta el negocio, que responde por él, por sus precios y por cumplir los turnos.</li>
        <li>
          En la medida en que la ley lo permita, no respondemos por ganancias perdidas, turnos no cumplidos, ausencias de clientes ni bloqueos de WhatsApp. En lo demás, nuestra
          responsabilidad llega hasta lo que el negocio pagó en los últimos tres meses, salvo dolo o culpa grave.
        </li>
      </ul>

      <h2>9. Datos personales</h2>
      <p>
        Cómo tratamos los datos está en la <Link to="/privacidad">política de privacidad</Link>. El negocio es responsable de los datos de sus clientes. Sa-Turno los guarda y los
        procesa por cuenta del negocio, solo para prestar el servicio.
      </p>

      <h2>10. Cambios en estos términos</h2>
      <p>
        Si los cambiamos, publicamos la versión nueva acá con su fecha. Si el cambio es importante, se lo avisamos antes a los negocios. Seguir usando el servicio después significa
        aceptarlos.
      </p>

      <h2>11. Ley aplicable</h2>
      <p>
        Estos términos se rigen por las leyes de la República Argentina.
        {TITULAR.jurisdiccion &&
          ` Ante cualquier conflicto son competentes los tribunales ordinarios de ${TITULAR.jurisdiccion}, salvo que la ley disponga otra cosa para los consumidores.`}
      </p>

      <h2>12. Contacto</h2>
      <p>
        Para cualquier consulta sobre estos términos, escribinos <Contacto />.
      </p>
    </>
  );
}

function Privacidad() {
  return (
    <>
      <p className="legal-entrada">
        Esta política explica qué datos usa Sa-Turno, para qué y qué podés hacer con ellos, según la Ley 25.326 de Protección de Datos Personales.
      </p>

      <h2>1. Quién es responsable</h2>
      <ul>
        <li>De los datos de los negocios y de quienes piden un turnero: Sa-Turno.</li>
        <li>De los datos de quienes reservan: el negocio donde reservaste. Sa-Turno los guarda y los procesa por cuenta de ese negocio, solo para prestarle el servicio.</li>
      </ul>
      <Titular />

      <h2>2. Qué datos usamos</h2>
      <h3>De quienes reservan</h3>
      <p>
        Nombre, número de WhatsApp, el dato extra que pida el negocio (por ejemplo, la patente o la obra social), los turnos que sacaste, cambiaste o cancelaste, y lo que anote el
        negocio: si fuiste, cuánto pagaste y sus notas. Si le escribís al WhatsApp de un negocio que responde en el chat, el sistema lee tu mensaje para contestarte y guarda solo lo
        necesario para la reserva en curso.
      </p>
      <h3>De los negocios</h3>
      <p>
        Nombre, dirección, WhatsApp, Instagram, logo, portada y fotos, servicios y precios, horarios, el equipo con sus fotos, los movimientos de caja y el usuario de acceso. Las
        claves no las vemos: las guarda cifradas el sistema de acceso. Si alguien del equipo prende las notificaciones del panel, guardamos el identificador que su navegador le da a
        ese dispositivo, y lo borramos cuando las apaga o cierra la sesión.
      </p>
      <h3>De quienes piden un turnero</h3>
      <p>Nombre, WhatsApp, nombre y rubro del negocio, el plan que les interesa y el mensaje que dejen.</p>
      <h3>En tu dispositivo</h3>
      <p>
        Si al reservar elegís «Recordarme en este dispositivo», tu nombre, tu número y tus próximos turnos quedan guardados en tu navegador, para que no tengas que escribirlos otra
        vez. El panel guarda la sesión iniciada. No usamos cookies de publicidad ni de seguimiento, ni herramientas de estadísticas de visitas.
      </p>

      <h2>3. Para qué los usamos</h2>
      <ul>
        <li>Para tomar, cambiar y cancelar turnos, y mostrárselos al negocio.</li>
        <li>Para mandar por WhatsApp los avisos que el negocio tenga prendidos: confirmación, recordatorios, cambios y cancelaciones.</li>
        <li>Para que el negocio vea su agenda, sus clientes, su caja y sus reportes.</li>
        <li>Para responder a quienes piden un turnero.</li>
      </ul>
      <p>
        No vendemos ni alquilamos datos, no los usamos para publicidad y no los compartimos con otros negocios: cada negocio ve solamente los suyos.
      </p>

      <h2>4. Con quién se comparten</h2>
      <p>Solo con los proveedores que hacen funcionar el servicio:</p>
      <ul>
        <li>Google (Firebase), donde se guardan los datos y se manejan los accesos. Sus servidores están en Estados Unidos.</li>
        <li>Vercel, que aloja esta página y procesa las reservas, con servidores en Estados Unidos y otros países.</li>
        <li>WhatsApp (Meta), por donde viajan los mensajes.</li>
        <li>Google, Apple, Mozilla o Microsoft, según el navegador, que entregan las notificaciones del panel a cada dispositivo. El contenido viaja cifrado.</li>
        <li>
          Si el negocio suma su agenda a Google Calendar o a otro calendario, los turnos se copian a esa cuenta con el nombre y el WhatsApp de cada cliente. Lo decide y lo maneja el
          negocio.
        </li>
      </ul>
      <p>
        Esos países pueden no tener una ley de datos equivalente a la argentina. Al usar el servicio, aceptás esa transferencia. También podemos entregar datos si los pide una
        autoridad competente, según la ley.
      </p>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <p>
        Los datos de un negocio y de sus clientes se guardan mientras exista el turnero, y se borran cuando el negocio pide la baja. Los pedidos de turnero se borran cuando creamos el
        turnero o descartamos el pedido.
      </p>

      <h2>6. Tus derechos</h2>
      <p>
        Podés pedir ver los datos que tenemos sobre vos, corregirlos o borrarlos. Si son datos de un turno, lo más rápido es pedírselo al negocio. También podés escribirnos{' '}
        <Contacto />. Respondemos los pedidos de acceso en 10 días corridos y los de corrección o borrado en 5 días hábiles. Si no querés recibir más avisos de un negocio, avisale a
        ese negocio.
      </p>
      <p className="legal-ley">
        El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se
        acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326.
      </p>
      <p className="legal-ley">
        La Agencia de Acceso a la Información Pública, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que
        interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.
      </p>

      <h2>7. Seguridad</h2>
      <p>
        Cada negocio entra con su usuario y su clave, y las reglas de la base de datos impiden que vea los datos de otro. La conexión va cifrada. Ningún sistema es infalible: si
        detectamos un problema que afecte tus datos, te avisamos.
      </p>

      <h2>8. Menores de edad</h2>
      <p>Sa-Turno es para negocios. Si sos menor de edad, sacá el turno con permiso de un adulto responsable.</p>

      <h2>9. Cambios</h2>
      <p>Si cambiamos esta política, publicamos la versión nueva acá con su fecha.</p>
    </>
  );
}

const DOCUMENTOS = {
  terminos: { titulo: 'Términos y condiciones', Cuerpo: Terminos, otro: { ruta: '/privacidad', texto: 'Política de privacidad' } },
  privacidad: { titulo: 'Política de privacidad', Cuerpo: Privacidad, otro: { ruta: '/terminos', texto: 'Términos y condiciones' } }
};

export default function Legal({ doc }) {
  const { titulo, Cuerpo, otro } = DOCUMENTOS[doc];
  const [modo, alternar] = useMarca(`${titulo} · Sa-Turno`);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [titulo]);

  return (
    <div className="legal">
      <Barra como={Link} to="/" aria-label="Sa-Turno, página principal" modo={modo} alCambiarModo={alternar} />
      <main>
        <article className="legal-texto">
          <h1>{titulo}</h1>
          <p className="legal-fecha">Última actualización: {ACTUALIZADO}</p>
          <Cuerpo />
        </article>
        <nav className="legal-pie" aria-label="Otros textos">
          <Link to={otro.ruta}>{otro.texto}</Link>
          <Link to="/">Volver a Sa-Turno</Link>
        </nav>
      </main>
    </div>
  );
}
