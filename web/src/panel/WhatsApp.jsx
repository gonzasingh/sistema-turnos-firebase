import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Girador, Icono, Segmentado, aFecha, haceCuanto, useAvisos } from '../ui/index.jsx';
import { Encabezado, Pestanas, Seccion, esperandoRespuesta, pestanasWhatsApp } from './comun.jsx';
import Avisos from './Avisos.jsx';
import { PLANTILLAS } from '../../../compartido/mensajes.js';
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

const fechaYHora = (ms) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(ms);

// Lo que impide que los mensajes por Meta lleguen, o que los va a impedir pronto.
export function problemaDeMeta(whatsapp, ahora = Date.now()) {
  if (whatsapp?.via !== 'meta' || !whatsapp.phoneNumberId || whatsapp.conectado === false) return null;
  const { falla, tokenVence } = whatsapp;
  if (falla?.codigo === 190 || (tokenVence > 0 && tokenVence < ahora)) {
    return { grave: true, texto: 'El token de Meta venció o lo dieron de baja: los avisos y las respuestas no salen. Cargá un token permanente.' };
  }
  if (falla?.codigo === 131030) return { grave: true, texto: 'Meta no deja escribirle a ese número. Con el número de prueba de Meta, agregalo como destinatario permitido.' };
  if (falla?.codigo === 132001) return { grave: true, texto: 'Falta aprobar una plantilla en Meta, o el nombre no coincide. Revisá la lista de abajo.' };
  if (falla) return { grave: true, texto: `El último mensaje no salió: ${falla.mensaje}` };
  if (tokenVence > 0) return { grave: false, texto: `El token que cargaste vence el ${fechaYHora(tokenVence)}. Ahí dejan de salir los mensajes: cargá uno permanente antes.` };
  return null;
}

function PorMeta({ negocio, mensajes }) {
  const avisar = useAvisos();
  const w = negocio.whatsapp ?? {};
  const conectado = w.via === 'meta' && Boolean(w.phoneNumberId) && w.conectado !== false;
  const [abierto, setAbierto] = useState(!conectado);
  const [form, setForm] = useState({ phoneNumberId: w.phoneNumberId ?? '', wabaId: w.wabaId ?? '', token: '' });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const poner = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value.trim() }));
  const problema = problemaDeMeta(w);
  const avisosA = w.avisosA ?? '';
  const destino = `${location.origin}/api/whatsapp`;
  const plantillas = mensajes.filter((m) => m.modo === 'plantilla').length;
  const libres = mensajes.filter((m) => m.modo === 'texto').length;

  const conectar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await datos.conectarMeta({ negocioId: negocio.id, ...form });
      setForm((f) => ({ ...f, token: '' }));
      setAbierto(false);
      avisar('WhatsApp quedó conectado con la API oficial', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      {conectado && (
        <div className={`conexion ${problema?.grave ? 'conexion-apagada' : 'conexion-ok'}`}>
          <span className="conexion-icono">
            <Icono n={problema?.grave ? 'warning' : 'check_circle'} lleno={!problema?.grave} tam={28} />
          </span>
          <div>
            <p className="t-titulo-g">{problema?.grave ? 'Conectado, pero no salen los mensajes' : 'Conectado con la API oficial'}</p>
            <p className="t-cuerpo apagado numeros">
              {w.numeroMeta || (w.numero ? telefonoLegible(w.numero) : '')}
              {w.numeroMeta || w.numero ? ' · ' : ''}ID {w.phoneNumberId}
            </p>
            {mensajes.length > 0 && (
              <p className="t-chico apagado numeros">
                Últimos mensajes: {libres} como texto libre (el cliente había escrito en las últimas 24 h) y {plantillas} con plantilla.
              </p>
            )}
            {!abierto && (
              <div className="acciones-fila">
                <Boton variante="tonal" tam="c" onClick={() => setAbierto(true)}>
                  Cambiar los datos
                </Boton>
              </div>
            )}
          </div>
        </div>
      )}
      {problema && <Aviso tono={problema.grave ? 'error' : 'alerta'}>{problema.texto}</Aviso>}
      {conectado && avisosA && !avisosA.endsWith('/api/whatsapp') && (
        <Aviso tono="error">
          Meta manda los mensajes que te escriben a {avisosA} y no a este sitio. En Meta for Developers, WhatsApp › Configuración, poné <code>{destino}</code> como URL de devolución de llamada.
        </Aviso>
      )}
      {abierto && (
        <form className="conexion" onSubmit={conectar}>
          <span className="conexion-icono">
            <Icono n="verified" tam={28} />
          </span>
          <div className="conexion-form">
            <p className="t-titulo">{conectado ? 'Cambiar la conexión' : 'Conectar con la API oficial de Meta'}</p>
            <p className="t-cuerpo apagado">
              Es la vía que Meta aprueba: no bloquea el número y sirve para mandar muchos avisos. Necesitás una cuenta de WhatsApp Business en Meta con el número del negocio.
            </p>
            <Campo etiqueta="Identificador del número" inputMode="numeric" autoComplete="off" ayuda="En Meta for Developers › WhatsApp › Configuración de la API." value={form.phoneNumberId} onChange={poner('phoneNumberId')} />
            <Campo etiqueta="Identificador de la cuenta" inputMode="numeric" autoComplete="off" ayuda="El de la cuenta de WhatsApp Business, en la misma pantalla, debajo del número." value={form.wabaId} onChange={poner('wabaId')} />
            <Campo
              etiqueta="Token permanente"
              type="password"
              autoComplete="off"
              ayuda="En business.facebook.com › Usuarios del sistema: creá uno, asignale la app y la cuenta, y generá un token que no venza con los permisos whatsapp_business_messaging y whatsapp_business_management. Se guarda cifrado."
              value={form.token}
              onChange={poner('token')}
              error={error}
            />
            <div className="acciones-fila">
              <Boton type="submit" tam="c" cargando={ocupado} disabled={!form.phoneNumberId || !form.wabaId || !form.token}>
                {ocupado ? 'Comprobando…' : conectado ? 'Guardar' : 'Conectar'}
              </Boton>
              {conectado && (
                <Boton variante="plano" tam="c" onClick={() => setAbierto(false)}>
                  Cancelar
                </Boton>
              )}
            </div>
          </div>
        </form>
      )}
    </>
  );
}

function PasarAWeb({ negocio }) {
  const avisar = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  const pasar = async () => {
    if (!window.confirm('¿Dejar de usar la API de Meta? Se borra el token guardado y vas a tener que escanear el código QR con el celular del negocio.')) return;
    setOcupado(true);
    try {
      await datos.usarWhatsAppWeb({ negocioId: negocio.id });
      avisar('Listo. Ahora generá el código QR para vincular el celular.');
    } catch (err) {
      avisar(mensajeDeError(err), { tono: 'error' });
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="conexion">
      <span className="conexion-icono">
        <Icono n="qr_code_2" tam={28} />
      </span>
      <div>
        <p className="t-titulo-g">Con el celular del negocio</p>
        <p className="t-cuerpo apagado">Se vincula como WhatsApp Web escaneando un código QR. No hace falta cuenta en Meta, pero no es la vía oficial y Meta puede bloquear un número que manda muchos mensajes.</p>
        <div className="acciones-fila">
          <Boton variante="tonal" tam="c" cargando={ocupado} onClick={pasar}>
            {negocio.whatsapp?.via === 'meta' ? 'Pasar a código QR' : 'Usar código QR'}
          </Boton>
        </div>
      </div>
    </div>
  );
}

function Conexion({ negocio, mensajes }) {
  const via = negocio.whatsapp?.via;
  const [elegida, setElegida] = useState(via ?? 'web');
  useEffect(() => setElegida(via ?? 'web'), [via]);
  return (
    <Seccion titulo="Conexión">
      <Segmentado
        etiqueta="Cómo se conecta WhatsApp"
        opciones={[
          { valor: 'web', texto: 'Con código QR', icono: 'qr_code_2' },
          { valor: 'meta', texto: 'API oficial de Meta', icono: 'verified' }
        ]}
        valor={elegida}
        alCambiar={setElegida}
      />
      {elegida === 'meta' ? (
        <PorMeta key={via} negocio={negocio} mensajes={mensajes} />
      ) : via === 'web' ? (
        <>
          <EstadoWeb negocio={negocio} />
          <Aviso tono="alerta" icono="warning">
            WhatsApp Web no es la vía oficial y Meta puede bloquear un número que manda muchos mensajes. Si te preocupa, pasate a la API oficial, apagá los avisos que no necesites o recordá los turnos a mano desde Inicio.
          </Aviso>
        </>
      ) : (
        <PasarAWeb negocio={negocio} />
      )}
    </Seccion>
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
  const { negocio, catalogo, mensajes, charlas, ahora, base } = useOutletContext();
  const via = negocio.whatsapp?.via;

  return (
    <div className="pagina">
      <Encabezado titulo="WhatsApp" detalle="Qué mensajes salen de tu número y cómo está conectado" />
      <Pestanas base={base} opciones={pestanasWhatsApp(mensajes.filter((m) => m.estado === 'fallido').length, esperandoRespuesta(charlas))} />

      <Conexion negocio={negocio} mensajes={mensajes} />

      {via === 'meta' && (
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
      )}

      {via && (
        <Seccion titulo="Qué mensajes salen">
          <Avisos negocio={negocio} catalogo={catalogo} hoy={ahora.fecha} />
        </Seccion>
      )}
    </div>
  );
}
