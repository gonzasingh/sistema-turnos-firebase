import { Aviso, Boton, Hoja, Icono, Interruptor, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import { esApple, instalada, useInstalar } from '../instalar.js';
import { SOPORTE } from './notificaciones.js';
import { textoDeNovedad, tipoDeNovedad } from '../../../compartido/novedades.js';

const ICONOS = { nuevo: 'event_available', cambio: 'event_repeat', cancelacion: 'event_busy' };
const TIPOS = [
  ['nuevos', 'Turnos nuevos', 'Los que reservan en tu página o por WhatsApp'],
  ['cambios', 'Cambios', 'Cuando alguien pasa su turno a otro horario'],
  ['cancelaciones', 'Cancelaciones', 'Con el motivo, si lo escribieron']
];

export const cuandoFue = (t) => aFecha(t.estado === 'cancelado' ? t.canceladoEn : t.modificadoPor === 'cliente' ? t.modificado : t.creado) ?? new Date();

const enCelular = () => window.matchMedia('(pointer: coarse)').matches;

function Instalar() {
  const instalar = useInstalar();
  if (instalada()) return null;
  const pasos = esApple
    ? 'En Safari, tocá Compartir y después «Agregar a inicio».'
    : enCelular()
      ? 'En Chrome, abrí el menú de los tres puntos y elegí «Instalar app» o «Agregar a la pantalla principal».'
      : 'En Chrome o Edge, tocá el ícono de instalar que aparece en la barra de direcciones.';
  return (
    <div className="novedades-instalar">
      <span className="novedades-icono">
        <Icono n="download" tam={22} />
      </span>
      <div>
        <p className="t-titulo">Instalá el panel como app</p>
        <p className="t-chico apagado">{instalar ? 'Queda con tu logo entre tus aplicaciones y abre directo en tu panel.' : pasos}</p>
      </div>
      {instalar && (
        <Boton tam="c" onClick={instalar}>
          Instalar
        </Boton>
      )}
    </div>
  );
}

export default function Novedades({ abierta, alCerrar, lista, avisos, demo, alVer, alMarcarTodas }) {
  const avisar = useAvisos();
  const donde = enCelular() ? 'este celular' : 'esta computadora';
  const bloqueados = SOPORTE === 'si' && !demo && avisos.permiso === 'denied';

  const detalle = demo
    ? 'En el ejemplo no salen de esta pantalla. En tu panel te llegan aunque lo tengas cerrado.'
    : SOPORTE === 'instalar'
      ? 'En iPhone y iPad funcionan con el panel instalado. Los pasos están más abajo.'
      : SOPORTE === 'no'
        ? 'Este navegador no los permite. Probá con Chrome, Edge, Firefox o Safari al día.'
        : bloqueados
          ? 'Están bloqueados en el navegador. Tocá el candado al lado de la dirección, permití las notificaciones y volvé a prenderlos.'
          : 'Te llegan aunque el panel esté cerrado.';

  const probar = async () => {
    if (await avisos.probar()) avisar(demo ? 'En el ejemplo no se mandan avisos de verdad' : 'Te mandamos un aviso de prueba', { icono: 'notifications_active' });
  };

  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo="Notificaciones" subtitulo={lista.length ? 'Lo que pasó y todavía no viste' : 'Estás al día'}>
      <div className="novedades">
        {lista.length > 0 && (
          <>
            <ul className="lista-grupo">
              {lista.map((t) => {
                const tipo = tipoDeNovedad(t);
                const { titulo, detalle: que } = textoDeNovedad(tipo, t);
                return (
                  <li key={t.id}>
                    <button type="button" className="novedades-fila" onClick={() => alVer(t)}>
                      <span className={`novedades-icono isla-${tipo}`}>
                        <Icono n={ICONOS[tipo]} tam={20} />
                      </span>
                      <span className="fila-texto">
                        <span className="t-titulo">{titulo}</span>
                        <span className="t-chico apagado">{que}</span>
                      </span>
                      <span className="t-chico apagado numeros">{haceCuanto(cuandoFue(t))}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Boton variante="tonal" tam="c" icono="check" onClick={alMarcarTodas}>
              Marcar todo como visto
            </Boton>
          </>
        )}

        <section className="novedades-caja">
          <Interruptor marcado={avisos.activo} disabled={avisos.ocupado || SOPORTE !== 'si' || bloqueados} alCambiar={(si) => (si ? avisos.prender() : avisos.apagar())} detalle={detalle}>
            <b>Avisos en {donde}</b>
          </Interruptor>
          {avisos.error && <Aviso tono="error">{avisos.error}</Aviso>}
          {avisos.activo && (
            <Boton variante="tonal" tam="c" icono="notifications_active" cargando={avisos.ocupado} onClick={probar}>
              Mandar una prueba
            </Boton>
          )}
        </section>

        <section className="novedades-caja">
          <h3 className="t-titulo">Qué te avisamos</h3>
          {TIPOS.map(([id, titulo, que]) => (
            <Interruptor key={id} marcado={avisos.ajustes[id]} alCambiar={(si) => avisos.ajustar(id, si)} detalle={que}>
              {titulo}
            </Interruptor>
          ))}
        </section>

        {!demo && <Instalar />}
      </div>
    </Hoja>
  );
}
