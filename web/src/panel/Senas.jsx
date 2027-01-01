import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { Aviso, Boton, Campo, Icono, Interruptor, Segmentado, haceCuanto, useAvisos } from '../ui/index.jsx';
import { pesos } from '../formato.js';
import { Seccion } from './comun.jsx';
import { SoloPro } from './Plan.jsx';
import { MINUTOS_PARA_PAGAR, ajustesDeCobro, cobroDe } from '../../../compartido/cobros.js';
import { variantes } from '../../../compartido/opciones.js';
import { permite } from '../../../compartido/planes.js';

const MODOS = [
  { valor: 'no', texto: 'No cobrar' },
  { valor: 'sena', texto: 'Seña' },
  { valor: 'total', texto: 'Pago completo' }
];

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
    if (!window.confirm('¿Desconectar Mercado Pago? Las reservas nuevas dejan de pedir seña. Las señas ya cobradas quedan en tu cuenta.')) return;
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
  const [form, setForm] = useState(() => ajustesDeCobro(negocio));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const conectado = Boolean(negocio.cobros?.conectado);

  useEffect(() => datos.escucharCobros(negocio.id, setCuenta, () => {}), [negocio.id]);
  useEffect(() => setForm(ajustesDeCobro(negocio)), [negocio.cobros?.conectado]);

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
      <SoloPro negocio={negocio} icono="payments" titulo="Seña con Mercado Pago">
        El cliente paga una seña o el turno completo al reservar, y la plata entra directo a tu cuenta. Menos turnos perdidos por gente que no viene.
      </SoloPro>
    );
  }

  const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const muestra = (catalogo?.servicios ?? []).filter((s) => s.activo !== false).flatMap(variantes).filter((s) => s.precio > 0).slice(0, 3);
  const vista = { ...negocio, cobros: { ...form, conectado: true, valor: Number(form.valor) } };

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    setGuardando(true);
    try {
      await datos.guardarCobros({ negocioId: negocio.id, modo: form.modo, tipo: form.tipo, valor: Number(form.valor), devolver: form.devolver });
      avisar(form.modo === 'no' ? 'Las reservas ya no piden pago' : 'Guardado', { icono: 'check_circle' });
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="formulario">
      <Conexion negocio={negocio} cuenta={cuenta} />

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
          {form.modo !== 'no' && muestra.length > 0 && (
            <ul className="senas-muestra numeros" aria-label="Cómo queda">
              {muestra.map((s) => {
                const c = cobroDe(vista, s);
                return (
                  <li key={`${s.id}-${s.elegidas?.[0].id ?? ''}`}>
                    <span>{s.nombre}</span>
                    <span className="apagado">{pesos(s.precio)}</span>
                    <strong>{c ? `paga ${pesos(c.monto)}` : 'sin pago'}</strong>
                  </li>
                );
              })}
            </ul>
          )}
        </Seccion>

        {form.modo !== 'no' && (
          <Seccion titulo="Si cancela">
            <Interruptor marcado={form.devolver !== false} alCambiar={(v) => cambiar('devolver', v)} detalle="Cuando cancela a tiempo desde su link. Si cancelás vos, elegís en cada turno.">
              Devolverle lo que pagó
            </Interruptor>
          </Seccion>
        )}

        <p className="t-chico apagado">
          Al reservar, el horario queda guardado {MINUTOS_PARA_PAGAR} minutos mientras paga. Si no paga, se libera solo. Los turnos que cargás vos desde el panel no piden pago.
        </p>
        {!conectado && form.modo !== 'no' && <Aviso tono="alerta">Conectá Mercado Pago para poder cobrar.</Aviso>}
        {error && <Aviso tono="error">{error}</Aviso>}
        <Boton type="submit" tam="g" cargando={guardando} disabled={!conectado && form.modo !== 'no'}>
          Guardar cambios
        </Boton>
      </form>
    </div>
  );
}
