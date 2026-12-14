import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Girador, Icono, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Encabezado, Seccion } from './comun.jsx';
import { PLANTILLAS, respuestaAutomatica, saludoChat } from '../../../compartido/mensajes.js';
import { telefonoLegible } from '../../../compartido/telefono.js';

function EstadoWeb({ negocio }) {
  const avisar = useAvisos();
  const [estado, setEstado] = useState(undefined);
  const [pedido, setPedido] = useState(null);
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => datos.escucharWhatsApp(negocio.id, setEstado, () => setEstado(null)), [negocio.id]);
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 5000);
    return () => clearInterval(reloj);
  }, []);

  if (estado === undefined) {
    return (
      <div className="pantalla-centro chica">
        <Girador />
      </div>
    );
  }

  const latido = aFecha(estado?.latido);
  const actualizado = aFecha(estado?.actualizado);
  const vivo = latido && ahora - latido.getTime() < 12 * 60000;

  if (estado?.estado === 'conectado') {
    if (!vivo) {
      return (
        <div className="conexion conexion-apagada">
          <span className="conexion-icono">
            <Icono n="error" tam={28} />
          </span>
          <div>
            <p className="t-titulo-g">El servicio de WhatsApp Web no está corriendo</p>
            <p className="t-cuerpo apagado">{latido ? `Última señal ${haceCuanto(latido)}. ` : ''}Los mensajes quedan en cola y salen cuando vuelva.</p>
          </div>
        </div>
      );
    }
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

  // Un código viejo no sirve: si el servicio se apagó mostrándolo, se vuelve a ofrecer generarlo.
  if (estado?.estado === 'esperando_qr' && estado.qr && (!actualizado || ahora - actualizado.getTime() < 5 * 60000)) {
    return (
      <div className="conexion conexion-qr">
        <img className="qr" src={estado.qr} alt="Código QR para vincular WhatsApp" width="240" height="240" />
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

  if (estado?.estado === 'reconectando' && vivo) {
    return (
      <div className="conexion">
        <span className="conexion-icono">
          <Girador tam={28} />
        </span>
        <div>
          <p className="t-titulo-g">Reconectando…</p>
          <p className="t-cuerpo apagado">Puede tardar unos segundos.</p>
        </div>
      </div>
    );
  }

  const esperando = pedido && ahora - pedido < 30000;
  const generar = async () => {
    setPedido(Date.now());
    setAhora(Date.now());
    try {
      await datos.pedirQr(negocio.id);
    } catch (e) {
      setPedido(null);
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  return (
    <div className="conexion">
      <span className="conexion-icono">
        <Icono n="qr_code_2" tam={28} />
      </span>
      <div>
        <p className="t-titulo-g">{estado?.estado === 'desvinculado' ? 'Se cerró la sesión desde el celular' : 'WhatsApp sin vincular'}</p>
        <p className="t-cuerpo apagado">
          {pedido && !esperando ? 'El servicio de WhatsApp no respondió. Probá de nuevo o avisale a quien te dio el turnero.' : 'Tené a mano el celular del negocio y generá el código para escanearlo.'}
        </p>
        <Boton variante="tonal" tam="c" cargando={Boolean(esperando)} onClick={generar}>
          Generar código QR
        </Boton>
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

      {!via && <Aviso tono="alerta">Este negocio no tiene WhatsApp configurado.</Aviso>}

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
