import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Icono, Interruptor, Segmentado, Selector, haceCuanto, useAvisos } from '../ui/index.jsx';
import { pesos } from '../formato.js';
import { Seccion } from './comun.jsx';
import { SoloPro } from './Plan.jsx';
import { ESPERAS, MINUTOS_PARA_PAGAR, RECARGO, ajustesDeCobro, cobroDe, conRecargo, esTransferencia, leerAlias } from '../../../compartido/cobros.js';
import { duracionTexto } from '../../../compartido/fechas.js';
import { variantes } from '../../../compartido/opciones.js';
import { permite } from '../../../compartido/planes.js';

const MODOS = [
  { valor: 'no', texto: 'No cobrar' },
  { valor: 'sena', texto: 'Seña' },
  { valor: 'total', texto: 'Pago completo' }
];

const VIAS = [
  { valor: 'transferencia', texto: 'Transferencia' },
  { valor: 'mercadopago', texto: 'Mercado Pago' }
];

// El que nunca eligió arranca por transferencia, salvo que ya tenga Mercado Pago conectado.
const formDe = (negocio) => ({ ...ajustesDeCobro(negocio), via: negocio.cobros?.via ?? (negocio.cobros?.conectado ? 'mercadopago' : 'transferencia') });

function DatosParaTransferir({ form, cambiar, error }) {
  return (
    <div className="formulario">
      <p className="t-cuerpo apagado">
        El cliente ve tu alias y el monto justo, con botones para copiarlos, y transfiere desde su banco o billetera. El horario queda guardado y el turno se confirma cuando vos tocás <strong>Me llegó</strong> en el Inicio del panel: recién
        ahí le sale el mensaje con todos los datos. No conectás ninguna cuenta ni pagás la comisión del link de pago.
      </p>
      <Campo etiqueta="Alias, CBU o CVU" icono="account_balance" autoComplete="off" autoCapitalize="none" spellCheck={false} value={form.alias} onChange={(e) => cambiar('alias', e.target.value)} error={error} />
      <Campo etiqueta="A nombre de quién está (opcional)" icono="person" value={form.titular} maxLength={80} onChange={(e) => cambiar('titular', e.target.value)} ayuda="Para que el cliente revise que transfiere a la cuenta correcta" />
      <Selector etiqueta="Cuánto le guardás el horario para transferir" value={form.espera} onChange={(e) => cambiar('espera', Number(e.target.value))} ayuda="Si avisa que ya transfirió, queda guardado hasta que vos lo revises">
        {ESPERAS.map((m) => (
          <option key={m} value={m}>
            {duracionTexto(m)}
          </option>
        ))}
      </Selector>
    </div>
  );
}

function Conexion({ negocio, cuenta }) {
  const avisar = useAvisos();
  const [ocupado, setOcupado] = useState(false);
  const [manual, setManual] = useState(false);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const conectado = Boolean(negocio.cobros?.conectado);

  const conectar = async () => {
    setOcupado(true);
    setError('');
    try {
      const r = await datos.conectarMercadoPago({ negocioId: negocio.id });
      if (r.url) return window.location.assign(r.url);
      if (r.manual) setManual(true);
      else avisar(r.cuenta ? `Mercado Pago conectado: ${r.cuenta}` : 'Mercado Pago conectado', { icono: 'check_circle' });
    } catch (e) {
      setError(mensajeDeError(e));
    }
    setOcupado(false);
  };

  const guardarToken = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      const r = await datos.guardarTokenMercadoPago({ negocioId: negocio.id, token: token.trim() });
      setToken('');
      setManual(false);
      avisar(r.cuenta ? `Mercado Pago conectado: ${r.cuenta}` : 'Mercado Pago conectado', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setOcupado(false);
    }
  };

  const desconectar = async () => {
    if (!window.confirm('¿Desconectar Mercado Pago? Las reservas nuevas dejan de pedir la seña por ahí. Las señas ya cobradas quedan en tu cuenta.')) return;
    try {
      await datos.desconectarMercadoPago({ negocioId: negocio.id });
      avisar('Mercado Pago desconectado');
    } catch (e) {
      avisar(mensajeDeError(e), { tono: 'error' });
    }
  };

  if (conectado && !manual) {
    return (
      <div className="conexion conexion-ok">
        <span className="conexion-icono">
          <Icono n="account_balance_wallet" tam={26} />
        </span>
        <div className="conexion-form">
          <p className="t-titulo">Mercado Pago conectado</p>
          <p className="t-cuerpo apagado">
            {cuenta?.cuenta ? <>Cobrás en la cuenta <strong>{cuenta.cuenta}</strong>. </> : ''}
            La plata va directo a tu cuenta{cuenta?.conectadoEn ? `, conectada ${haceCuanto(cuenta.conectadoEn)}` : ''}.
          </p>
          {cuenta?.error && <Aviso tono="error">{cuenta.error}</Aviso>}
          <div className="acciones-fila">
            <Boton variante="plano" tam="c" onClick={desconectar}>
              Desconectar
            </Boton>
          </div>
        </div>
      </div>
    );
  }

  if (manual) {
    return (
      <form className="conexion" onSubmit={guardarToken}>
        <span className="conexion-icono">
          <Icono n="key" tam={26} />
        </span>
        <div className="conexion-form">
          <p className="t-titulo">Pegá tu token de Mercado Pago</p>
          <ol className="t-cuerpo apagado pasos-lista">
            <li>
              Entrá a{' '}
              <a href="https://www.mercadopago.com.ar/developers/panel/app" target="_blank" rel="noreferrer">
                mercadopago.com.ar/developers
              </a>{' '}
              con la cuenta del negocio y creá una aplicación de pagos online (Checkout Pro).
            </li>
            <li>
              En <strong>Credenciales de producción</strong> copiá el <strong>Access Token</strong>: empieza con APP_USR-.
            </li>
          </ol>
          <Campo etiqueta="Access Token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} error={error} />
          <div className="acciones-fila">
            <Boton type="submit" tam="c" cargando={ocupado} disabled={token.trim().length < 20}>
              {ocupado ? 'Comprobando…' : 'Conectar'}
            </Boton>
            <Boton variante="plano" tam="c" onClick={() => setManual(false)}>
              Cancelar
            </Boton>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="conexion">
      <span className="conexion-icono">
        <Icono n="account_balance_wallet" tam={26} />
      </span>
      <div className="conexion-form">
        <p className="t-titulo">Conectá tu cuenta de Mercado Pago</p>
        <p className="t-cuerpo apagado">Los clientes pagan con tarjeta o dinero en cuenta y la plata entra directo a tu cuenta. Sa-Turno no se queda con nada.</p>
        {error && <Aviso tono="error">{error}</Aviso>}
        <div className="acciones-fila">
          <Boton tam="c" icono="link" cargando={ocupado} onClick={conectar}>
            Conectar Mercado Pago
          </Boton>
        </div>
      </div>
    </div>
  );
}

export default function Senas({ negocio, catalogo }) {
  const avisar = useAvisos();
  const [params, setParams] = useSearchParams();
  const [cuenta, setCuenta] = useState(null);
  const [form, setForm] = useState(() => formDe(negocio));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const conectado = Boolean(negocio.cobros?.conectado);

  useEffect(() => datos.escucharCobros(negocio.id, setCuenta, () => {}), [negocio.id]);
  useEffect(() => setForm(formDe(negocio)), [negocio.cobros?.conectado]);

  // La vuelta de Mercado Pago después de autorizar.
  useEffect(() => {
    const mp = params.get('mp');
    if (!mp) return;
    if (mp === 'ok') avisar('Mercado Pago conectado', { icono: 'check_circle' });
    else avisar('No se pudo conectar Mercado Pago. Probá de nuevo.', { tono: 'error' });
    setParams({ ver: 'senas' }, { replace: true });
  }, []);

  if (!permite(negocio, 'cobros')) {
    return (
      <SoloPro negocio={negocio} icono="payments" titulo="Seña al reservar">
        El cliente paga una seña o el turno completo al reservar, por transferencia o con Mercado Pago, y la plata entra directo a tu cuenta. Menos turnos perdidos por gente que no viene.
      </SoloPro>
    );
  }

  const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const muestra = (catalogo?.servicios ?? []).filter((s) => s.activo !== false).flatMap(variantes).filter((s) => s.precio > 0).slice(0, 3);
  const porTransferencia = esTransferencia(form);
  const alias = leerAlias(form.alias);
  const vista = { ...negocio, cobros: { ...form, conectado: true, alias: alias ?? 'sin-alias', valor: Number(form.valor) } };
  const aumenta = Boolean(form.recargo) && conectado && !porTransferencia;
  const listo = form.modo === 'no' || (porTransferencia ? Boolean(alias) : conectado);

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      // El alias va solo si está completo: así se puede apagar la seña o usar Mercado Pago sin tenerlo.
      await datos.guardarCobros({ negocioId: negocio.id, via: form.via, ...(alias || porTransferencia ? { alias: form.alias } : {}), titular: form.titular, espera: form.espera, modo: form.modo, tipo: form.tipo, valor: Number(form.valor), devolver: form.devolver, recargo: form.recargo });
      avisar(form.modo === 'no' ? 'Las reservas ya no piden pago' : 'Guardado', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="formulario">
      <Seccion titulo="Cómo te pagan">
        <Segmentado etiqueta="Cómo te pagan" opciones={VIAS} valor={form.via} alCambiar={(v) => cambiar('via', v)} />
      </Seccion>
      {porTransferencia ? (
        <DatosParaTransferir form={form} cambiar={cambiar} error={form.alias.trim() && !alias ? 'El alias tiene de 6 a 20 letras, números, puntos o guiones. El CBU o CVU, 22 números.' : null} />
      ) : (
        <Conexion negocio={negocio} cuenta={cuenta} />
      )}

      <form className="formulario" onSubmit={guardar} noValidate>
        <Seccion titulo="Qué paga el cliente al reservar">
          <Segmentado etiqueta="Qué paga el cliente al reservar" opciones={MODOS} valor={form.modo} alCambiar={(v) => cambiar('modo', v)} />
          {form.modo === 'sena' && (
            <div className="campo-grupo senas-valor">
              <Segmentado
                etiqueta="Cómo se calcula la seña"
                opciones={[
                  { valor: 'porcentaje', texto: 'Porcentaje' },
                  { valor: 'monto', texto: 'Monto fijo' }
                ]}
                valor={form.tipo}
                alCambiar={(v) => setForm((f) => ({ ...f, tipo: v, valor: v === 'monto' ? 5000 : 30 }))}
              />
              <Campo
                etiqueta={form.tipo === 'monto' ? 'Monto de la seña' : 'Porcentaje del precio'}
                type="number"
                inputMode="numeric"
                min={form.tipo === 'monto' ? 100 : 5}
                max={form.tipo === 'monto' ? undefined : 100}
                icono={form.tipo === 'monto' ? 'payments' : 'percent'}
                value={form.valor}
                onChange={(e) => cambiar('valor', e.target.value)}
              />
            </div>
          )}
          {form.modo === 'total' && <p className="t-chico apagado">Los servicios sin precio cargado se reservan sin pagar.</p>}
          {(form.modo !== 'no' || aumenta) && muestra.length > 0 && (
            <ul className="senas-muestra numeros" aria-label="Cómo queda">
              {muestra.map((s) => {
                const final = conRecargo(vista, s);
                const c = cobroDe(vista, final);
                return (
                  <li key={`${s.id}-${s.elegidas?.[0].id ?? ''}`}>
                    <span>{s.nombre}</span>
                    <span className="apagado">{aumenta ? `${pesos(s.precio)} → ${pesos(final.precio)}` : pesos(final.precio)}</span>
                    <strong>{c ? `paga ${pesos(c.monto)}` : 'sin pago'}</strong>
                  </li>
                );
              })}
            </ul>
          )}
        </Seccion>

        {conectado && !porTransferencia && (
          <Seccion titulo="Comisiones de Mercado Pago">
            <Interruptor
              marcado={Boolean(form.recargo)}
              alCambiar={(v) => cambiar('recargo', v)}
              detalle="Para compensar lo que te descuenta Mercado Pago. Vale para la web, WhatsApp y los turnos que cargás vos; los ya reservados no cambian."
            >
              Aumentar un {RECARGO} % todos los precios
            </Interruptor>
          </Seccion>
        )}

        {form.modo !== 'no' && (
          <Seccion titulo="Si cancela">
            <Interruptor marcado={form.devolver !== false} alCambiar={(v) => cambiar('devolver', v)} detalle={porTransferencia ? 'Cuando cancela a tiempo. La transferencia de vuelta la hacés vos; el asistente de WhatsApp lo cuenta así.' : 'Cuando cancela a tiempo desde su link. Si cancelás vos, elegís en cada turno.'}>
              Devolverle lo que pagó
            </Interruptor>
          </Seccion>
        )}

        <p className="t-chico apagado">
          {porTransferencia
            ? 'Si no avisa que transfirió en ese plazo, el horario se libera solo. Las reservas del asistente de WhatsApp funcionan igual: si en sus indicaciones le habías explicado la seña o el alias, borralo de ahí.'
            : `Al reservar, el horario queda guardado ${MINUTOS_PARA_PAGAR} minutos mientras paga. Si no paga, se libera solo.`}{' '}
          Los turnos que cargás vos desde el panel no piden pago.
        </p>
        {!listo && <Aviso tono="alerta">{porTransferencia ? 'Cargá tu alias, CBU o CVU para poder cobrar.' : 'Conectá Mercado Pago para poder cobrar.'}</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
        <Boton type="submit" tam="g" cargando={guardando} disabled={!listo}>
          Guardar cambios
        </Boton>
      </form>
    </div>
  );
}
