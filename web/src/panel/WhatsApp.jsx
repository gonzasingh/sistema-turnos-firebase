import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { Aviso, Boton, Girador, Icono, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Encabezado, Seccion } from './comun.jsx';
import { PLANTILLAS, respuestaAutomatica, saludoChat } from '../../../compartido/mensajes.js';
import { telefonoLegible } from '../../../compartido/telefono.js';

function EstadoWeb({ negocio }) {
  const [estado, setEstado] = useState(undefined);
  useEffect(() => datos.escucharWhatsApp(negocio.id, setEstado, () => setEstado(null)), [negocio.id]);

  if (estado === undefined) {
    return (
      <div className="pantalla-centro chica">
        <Girador />
      </div>
    );
  }

  const latido = aFecha(estado?.latido);
  const apagado = !estado || !latido || Date.now() - latido.getTime() > 3 * 60000;

  if (apagado) {
    return (
      <div className="conexion conexion-apagada">
        <span className="conexion-icono">
          <Icono n="error" tam={28} />
        </span>
        <div>
          <p className="t-titulo-g">El servicio de WhatsApp Web no está corriendo</p>
          <p className="t-cuerpo apagado">
            {latido ? `Última señal ${haceCuanto(latido)}.` : 'Todavía no se conectó nunca.'} Prendé la compu o el servidor donde corre <code>whatsapp-web</code>. Mientras tanto los mensajes quedan en cola y salen cuando vuelva.
          </p>
        </div>
      </div>
    );
  }

  if (estado.estado === 'conectado') {
    return (
      <div className="conexion conexion-ok">
        <span className="conexion-icono">
          <Icono n="check_circle" lleno tam={28} />
        </span>
        <div>
          <p className="t-titulo-g">Conectado</p>
          <p className="t-cuerpo apagado numeros">
            {estado.numero ? telefonoLegible(estado.numero) : ''}
            {estado.conectadoEn ? ` · desde ${haceCuanto(estado.conectadoEn)}` : ''}
          </p>
          <p className="t-chico apagado">Para desvincularlo: WhatsApp en el celular › Dispositivos vinculados › Turnos › Cerrar sesión.</p>
        </div>
      </div>
    );
  }

  if (estado.estado === 'esperando_qr') {
    return (
      <div className="conexion conexion-qr">
        {estado.qr ? <img className="qr" src={estado.qr} alt="Código QR para vincular WhatsApp" width="240" height="240" /> : <Girador />}
        <ol className="pasos-qr t-cuerpo">
          <li>Abrí WhatsApp en el celular del negocio.</li>
          <li>
            Tocá <strong>Dispositivos vinculados</strong> y después <strong>Vincular un dispositivo</strong>.
          </li>
          <li>Apuntá la cámara a este código. Se renueva solo cada unos segundos.</li>
        </ol>
        {datos.modo === 'demo' && <p className="t-chico apagado">En la demo se conecta solo en unos segundos.</p>}
      </div>
    );
  }

  return (
    <div className="conexion">
      <span className="conexion-icono">
        <Girador tam={28} />
      </span>
      <div>
        <p className="t-titulo-g">{estado.estado === 'desvinculado' ? 'Se cerró la sesión desde el celular' : 'Reconectando…'}</p>
        <p className="t-cuerpo apagado">En unos segundos aparece un código nuevo para vincular.</p>
      </div>
    </div>
  );
}

function Plantilla({ p }) {
  const avisar = useAvisos();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(p.texto);
      avisar('Texto copiado', { icono: 'content_copy' });
    } catch {
      avisar('No se pudo copiar. Seleccioná el texto a mano.', { tono: 'error' });
    }
  };
  return (
    <li className="plantilla">
      <div className="plantilla-cabeza">
        <code className="t-titulo">{p.nombre}</code>
        <Boton variante="plano" tam="c" icono="content_copy" onClick={copiar}>
          Copiar
        </Boton>
      </div>
      <p className="t-cuerpo">{p.texto}</p>
    </li>
  );
}

export default function WhatsApp() {
  const { negocio, mensajes } = useOutletContext();
  const via = negocio.whatsapp?.via;
  const ejemplo =
    via === 'web'
      ? saludoChat({ negocio, nombre: 'Lucía' })
      : respuestaAutomatica({ negocio, nombre: 'Lucía', linkReservas: `https://…/${negocio.id}` });
  const plantillas = mensajes.filter((m) => m.modo === 'plantilla').length;
  const libres = mensajes.filter((m) => m.modo === 'texto').length;

  return (
    <div className="pagina">
      <Encabezado titulo="WhatsApp" detalle={via === 'web' ? 'Conexión por WhatsApp Web con el número del negocio' : 'API oficial de WhatsApp Business (Meta)'} />

      {!via && <Aviso tono="alerta">Este negocio no tiene WhatsApp configurado. Elegí "meta" o "web" en su archivo de negocios/.</Aviso>}

      {via === 'web' && (
        <>
          <EstadoWeb negocio={negocio} />
          <Aviso tono="alerta" icono="warning">
            WhatsApp Web no es la vía oficial. Usalo con poco volumen y solo con clientes que te escriben o reservan: si WhatsApp detecta envíos masivos puede bloquear el número.
          </Aviso>
        </>
      )}

      {via === 'meta' && (
        <>
          <div className={`conexion ${negocio.whatsapp?.phoneNumberId ? 'conexion-ok' : 'conexion-apagada'}`}>
            <span className="conexion-icono">
              <Icono n={negocio.whatsapp?.phoneNumberId ? 'check_circle' : 'warning'} lleno={Boolean(negocio.whatsapp?.phoneNumberId)} tam={28} />
            </span>
            <div>
              <p className="t-titulo-g">{negocio.whatsapp?.phoneNumberId ? 'Número de Meta configurado' : 'Falta el número de Meta'}</p>
              <p className="t-cuerpo apagado">
                {negocio.whatsapp?.phoneNumberId
                  ? `ID ${negocio.whatsapp.phoneNumberId}${negocio.whatsapp.numero ? ` · ${negocio.whatsapp.numero}` : ''}`
                  : 'Completá whatsapp.phoneNumberId en el archivo del negocio y volvé a sincronizar.'}
              </p>
              {mensajes.length > 0 && (
                <p className="t-chico apagado numeros">
                  Últimos mensajes: {libres} como texto libre (el cliente había escrito en las últimas 24 h) y {plantillas} con plantilla.
                </p>
              )}
            </div>
          </div>
          <Seccion titulo="Plantillas para aprobar en Meta">
            <p className="t-cuerpo apagado">
              Se usan solo cuando el cliente no escribió en las últimas 24 h. Crealas en WhatsApp Manager con categoría Utilidad, idioma Español (ARG) y exactamente este nombre y texto.
            </p>
            <ul className="lista-grupo plantillas">
              {Object.values(PLANTILLAS).map((p) => (
                <Plantilla key={p.nombre} p={p} />
              ))}
            </ul>
          </Seccion>
        </>
      )}

      {via && (
        <Seccion titulo="Respuesta automática">
          <p className="t-cuerpo apagado">
            Cuando alguien escribe al WhatsApp del negocio le llega esto (una vez cada 6 h).
            {via === 'web'
              ? ' Si escribe «turno» reserva sin salir del chat, y con «cancelar» anula su turno.'
              : ' Si ya tiene un turno, le mostramos el suyo con el link para cambiarlo.'}
          </p>
          <div className="burbuja-fondo">
            <div className="burbuja">
              {ejemplo.split('\n').map((l, i) => (
                <p key={i}>{l || ' '}</p>
              ))}
            </div>
          </div>
        </Seccion>
      )}
    </div>
  );
}
