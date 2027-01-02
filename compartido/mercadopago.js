// La seña con Mercado Pago: conectar la cuenta de cada negocio, armar el pago, recibir el aviso y devolver.
// Con MP_CLIENT_ID y MP_CLIENT_SECRET cada negocio conecta su cuenta en dos toques; sin eso pega su token de producción.
import { ESPERAS, MINUTOS_PARA_PAGAR, MODOS_COBRO, SENA_BASE, VIAS_COBRO, ajustesDeCobro, campoDelAdelanto, esTransferencia, leerAlias } from './cobros.js';
import { aHora, fechaLarga } from './fechas.js';
import { ID_VALIDO } from './negocio.js';
import { permite } from './planes.js';

const API = 'https://api.mercadopago.com';
const AUTORIZAR = 'https://auth.mercadopago.com/authorization';
const DIA = 86400000;
// Lo que le llega al negocio, sin lo que descuenta Mercado Pago. null si no lo informa.
function netoDe(pago) {
  const neto = Math.round(Number(pago.transaction_details?.net_received_amount));
  return neto > 0 && neto <= Number(pago.transaction_amount) ? neto : null;
}

const ID_PAGO = /^\d{1,20}$/;
const ID_TURNO = /^[A-Za-z0-9]{10,40}$/;

function mensajeDe(estado, cuerpo) {
  if (estado === 401 || estado === 403) return 'Mercado Pago rechazó la cuenta. Volvé a conectarla desde el panel.';
  const detalle = cuerpo?.message || cuerpo?.error || '';
  return `Mercado Pago contestó ${estado}${detalle ? `: ${String(detalle).slice(0, 160)}` : ''}`;
}

export function crearMercadoPago({ db, FieldValue, fallar, cofre, reservas, direccion, clientId = '', clientSecret = '', pedir = fetch, ahora = () => Date.now(), alConfirmar = async () => {} }) {
  const base = (negocioId) => db.collection('negocios').doc(negocioId);
  const privado = (negocioId) => base(negocioId).collection('privado').doc('mercadopago');
  const ajustes = (negocioId) => base(negocioId).collection('ajustes').doc('cobros');
  const raiz = () => direccion().replace(/\/$/, '');
  const conOAuth = Boolean(clientId && clientSecret);
  const vuelta = () => `${raiz()}/api/mercadopago/vuelta`;

  async function llamar(token, ruta, { metodo = 'GET', cuerpo, clave } = {}) {
    const r = await pedir(`${API}${ruta}`, {
      method: metodo,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...(clave ? { 'X-Idempotency-Key': clave } : {})
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(15000)
    });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(mensajeDe(r.status, datos)), { estado: r.status });
    return datos;
  }

  async function guardarCuenta(negocio, { token, renovar = null, venceEn = null, modo }) {
    const yo = await llamar(token, '/users/me');
    await privado(negocio.id).set({
      token: cofre.cerrar(token),
      renovar: renovar ? cofre.cerrar(renovar) : null,
      vence: venceEn ? ahora() + venceEn * 1000 : null,
      usuario: String(yo.id ?? ''),
      actualizado: FieldValue.serverTimestamp()
    });
    await ajustes(negocio.id).set({ cuenta: yo.nickname || yo.email || String(yo.id ?? ''), usuario: String(yo.id ?? ''), modo, conectadoEn: FieldValue.serverTimestamp(), error: null });
    await base(negocio.id).set({ cobros: { ...ajustesDeCobro(negocio), conectado: true } }, { merge: true });
    return { cuenta: yo.nickname || yo.email || '' };
  }

  // El token de la cuenta del negocio. Los que vienen de conectar la cuenta vencen a los 180 días: se renuevan antes.
  async function tokenDe(negocio) {
    const snap = await privado(negocio.id).get();
    if (!snap.exists) throw fallar('failed-precondition', 'Mercado Pago no está conectado');
    const p = snap.data();
    if (p.renovar && p.vence && p.vence - ahora() < 7 * DIA && conOAuth) {
      try {
        const r = await llamar(null, '/oauth/token', {
          metodo: 'POST',
          cuerpo: { client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token', refresh_token: cofre.abrir(p.renovar) }
        });
        await privado(negocio.id).update({ token: cofre.cerrar(r.access_token), renovar: r.refresh_token ? cofre.cerrar(r.refresh_token) : p.renovar, vence: ahora() + (r.expires_in ?? 15552000) * 1000 });
        return r.access_token;
      } catch (e) {
        console.error('renovar mercadopago', e);
        await ajustes(negocio.id).set({ error: 'No se pudo renovar la conexión con Mercado Pago. Volvé a conectar la cuenta.' }, { merge: true });
      }
    }
    return cofre.abrir(p.token);
  }

  async function leerNegocio(id) {
    if (!ID_VALIDO.test(String(id ?? ''))) return null;
    const snap = await base(id).get();
    return snap.exists ? { id: snap.id, ...snap.data() } : null;
  }

  // El pago de Checkout Pro. Solo medios que se acreditan en el momento: sin efectivo en Rapipago ni Pago Fácil.
  async function cobrar(negocio, { turnoId, turno, cobro, token, vence }) {
    const link = `${raiz()}/${negocio.id}/turno/${turnoId}?t=${encodeURIComponent(token)}`;
    const hasta = Math.min(vence, ahora() + MINUTOS_PARA_PAGAR * 60000);
    const titulo = `${cobro.tipo === 'total' ? 'Turno' : 'Seña'}: ${turno.servicioNombre}`.slice(0, 120);
    const r = await llamar(await tokenDe(negocio), '/checkout/preferences', {
      metodo: 'POST',
      clave: `preferencia-${negocio.id}-${turnoId}`,
      cuerpo: {
        items: [{ id: turno.servicioId, title: titulo, description: `${negocio.nombre}, ${fechaLarga(turno.fecha)} a las ${aHora(turno.hora)}`.slice(0, 250), quantity: 1, unit_price: cobro.monto, currency_id: 'ARS' }],
        payer: { name: turno.cliente.nombre },
        external_reference: turnoId,
        metadata: { negocio_id: negocio.id, turno_id: turnoId },
        notification_url: `${raiz()}/api/mercadopago/aviso?negocio=${negocio.id}`,
        back_urls: { success: link, pending: link, failure: link },
        auto_return: 'approved',
        binary_mode: true,
        expires: true,
        expiration_date_from: new Date(ahora() - 60000).toISOString(),
        expiration_date_to: new Date(hasta).toISOString(),
        payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] }
      }
    });
    if (!r.init_point) throw new Error('Mercado Pago no devolvió el link de pago');
    return { id: String(r.id ?? ''), link: r.init_point };
  }

  async function devolver(negocio, adelanto) {
    if (!ID_PAGO.test(String(adelanto?.idPago ?? ''))) throw new Error('Falta el número de pago');
    return llamar(await tokenDe(negocio), `/v1/payments/${adelanto.idPago}/refunds`, { metodo: 'POST', cuerpo: {}, clave: `devolucion-${adelanto.idPago}` });
  }

  // Anota en el turno cuánto llegó de ese pago. En una transacción: si mientras tanto se devolvió, no lo toca.
  function anotarNeto(ref, pago) {
    const neto = netoDe(pago);
    return db.runTransaction(async (tx) => {
      const t = (await tx.get(ref)).data();
      const campo = campoDelAdelanto(t?.adelanto);
      if (!neto || t?.adelanto?.idPago !== String(pago.id) || !t[campo]?.online || t[campo].neto != null) return null;
      tx.update(ref, { [`${campo}.neto`]: neto });
      return neto;
    });
  }

  // Mira el pago en Mercado Pago (no se cree lo que llega en el aviso) y, si está aprobado, confirma el turno.
  async function acreditar(negocio, pagoId) {
    if (!ID_PAGO.test(String(pagoId))) return 'ignorado';
    const pago = await llamar(await tokenDe(negocio), `/v1/payments/${pagoId}`);
    const turnoId = String(pago.external_reference ?? '');
    if (!ID_TURNO.test(turnoId)) return 'ignorado';
    const apartadoRef = base(negocio.id).collection('apartados').doc(turnoId);
    const turnoRef = base(negocio.id).collection('turnos').doc(turnoId);

    if (['refunded', 'charged_back'].includes(pago.status)) {
      const t = await turnoRef.get();
      const adelanto = t.exists ? t.data().adelanto : null;
      if (adelanto?.idPago === String(pago.id) && adelanto.estado !== 'devuelto') {
        await turnoRef.update({ 'adelanto.estado': 'devuelto', 'adelanto.devueltoEn': FieldValue.serverTimestamp(), [campoDelAdelanto(adelanto)]: null });
      }
      return pago.status;
    }
    const ap = await apartadoRef.get();
    if (!ap.exists) return 'ignorado';
    if (pago.status !== 'approved') {
      if (ap.data().estado === 'esperando') await apartadoRef.update({ ultimoPago: { id: String(pago.id), estado: String(pago.status ?? ''), detalle: String(pago.status_detail ?? '') } });
      return String(pago.status ?? 'desconocido');
    }
    if (pago.currency_id !== 'ARS' || Number(pago.transaction_amount) + 0.01 < ap.data().cobro.monto) {
      await apartadoRef.update({ ultimoPago: { id: String(pago.id), estado: 'monto-distinto', monto: Number(pago.transaction_amount) } });
      return 'monto-distinto';
    }
    const r = await reservas.confirmarPago(negocio, turnoId, { id: pago.id, monto: Number(pago.transaction_amount), neto: netoDe(pago) });
    if (r.resultado === 'ya') await anotarNeto(turnoRef, pago);
    if (r.resultado === 'sin-lugar' || r.resultado === 'devolver') {
      // Pagó tarde y el horario ya era de otro, ya no lo quería o pagó dos veces: se le devuelve todo.
      try {
        await devolver(negocio, { idPago: String(pago.id) });
        await apartadoRef.update({ devuelto: FieldValue.arrayUnion(String(pago.id)) });
      } catch (e) {
        console.error('devolver', e);
        await apartadoRef.update({ error: `No se pudo devolver el pago ${pago.id}: ${String(e.message).slice(0, 160)}` });
      }
    }
    if (r.resultado === 'confirmado') await alConfirmar(negocio, turnoId);
    return r.resultado;
  }

  // El aviso de Mercado Pago: { type: 'payment', data: { id } } o, en el formato viejo, ?topic=payment&id=.
  async function recibirAviso({ query = {}, cuerpo = {} }) {
    const tipo = cuerpo.type ?? query.type ?? query.topic;
    const id = cuerpo.data?.id ?? query['data.id'] ?? query.id;
    if (tipo !== 'payment' || !id) return 'ignorado';
    const negocio = await leerNegocio(query.negocio);
    if (!negocio) return 'ignorado';
    try {
      return await acreditar(negocio, String(id));
    } catch (e) {
      // Un pago que no es de esta cuenta, o una cuenta desconectada: no tiene sentido que Mercado Pago reintente.
      if (e.estado === 404 || e.codigo === 'failed-precondition') return 'ignorado';
      throw e;
    }
  }

  async function exigirEquipo(d, quien, { plan = true } = {}) {
    const id = String(d.negocioId ?? '');
    if (!ID_VALIDO.test(id)) throw fallar('invalid-argument', 'Revisá el negocio');
    const perfil = quien?.uid ? await db.doc(`usuarios/${quien.uid}`).get() : null;
    if (!perfil?.exists || (perfil.data().rol !== 'admin' && perfil.data().negocioId !== id)) throw fallar('permission-denied', 'No tenés acceso a este negocio');
    const negocio = await leerNegocio(id);
    if (!negocio) throw fallar('not-found', 'No encontramos ese negocio');
    if (plan && !permite(negocio, 'cobros')) throw fallar('failed-precondition', 'Cobrar la seña viene con el plan Pro');
    return negocio;
  }

  const operaciones = {
    // Con la app de Sa-Turno configurada devuelve el link para autorizar; sin ella, el panel pide el token.
    async conectarMercadoPago(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      if (!conOAuth) return { manual: true };
      const estado = cofre.cerrar(JSON.stringify({ n: negocio.id, u: quien.uid, v: ahora() + 15 * 60000 }));
      const url = new URL(AUTORIZAR);
      Object.entries({ client_id: clientId, response_type: 'code', platform_id: 'mp', state: estado, redirect_uri: vuelta() }).forEach(([k, v]) => url.searchParams.set(k, v));
      return { url: url.toString() };
    },

    async guardarTokenMercadoPago(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      const token = String(d.token ?? '').trim();
      if (!/^APP_USR-[\w-]{20,200}$/.test(token)) {
        throw fallar('invalid-argument', token.startsWith('TEST-') ? 'Ese es un token de prueba. Pegá el de producción (empieza con APP_USR-).' : 'Ese token no parece completo. Copialo de nuevo: empieza con APP_USR-.');
      }
      try {
        return await guardarCuenta(negocio, { token, modo: 'token' });
      } catch (e) {
        if (e.codigo) throw e;
        throw fallar('failed-precondition', e.estado === 401 ? 'Mercado Pago no reconoce ese token. Revisá que sea el de producción.' : e.message);
      }
    },

    async desconectarMercadoPago(d, quien) {
      const negocio = await exigirEquipo(d, quien, { plan: false });
      await privado(negocio.id).delete();
      await ajustes(negocio.id).delete();
      const cobros = ajustesDeCobro(negocio);
      await base(negocio.id).set({ cobros: { ...cobros, conectado: false, recargo: false, modo: esTransferencia(cobros) ? cobros.modo : 'no' } }, { merge: true });
      return { ok: true };
    },

    // Los pagos de antes de que se guardara el neto. El panel lo pide cuando ve alguno sin ese dato; se hace una vez por cuenta
    // conectada y, si Mercado Pago no contesta, queda para la próxima.
    async completarNetos(d, quien) {
      const negocio = await exigirEquipo(d, quien, { plan: false });
      const ref = ajustes(negocio.id);
      if ((await ref.get()).data()?.netosAlDia) return { completados: 0 };
      const token = await tokenDe(negocio);
      const turnos = await base(negocio.id).collection('turnos').where('adelanto.medio', '==', 'mercadopago').get();
      let completados = 0;
      for (const t of turnos.docs) {
        const { adelanto, ...x } = t.data();
        const cobro = x[campoDelAdelanto(adelanto)];
        if (!cobro?.online || cobro.neto != null || !ID_PAGO.test(String(adelanto.idPago ?? ''))) continue;
        // Un pago de una cuenta anterior ya no se puede mirar: queda con el monto completo.
        const pago = await llamar(token, `/v1/payments/${adelanto.idPago}`).catch((e) => {
          if (e.estado === 404) return null;
          throw fallar('unavailable', e.message);
        });
        if (pago && (await anotarNeto(t.ref, pago))) completados += 1;
      }
      await ref.set({ netosAlDia: true }, { merge: true });
      return { completados };
    },

    async guardarCobros(d, quien) {
      const negocio = await exigirEquipo(d, quien);
      const actual = ajustesDeCobro(negocio);
      const via = VIAS_COBRO.includes(d.via) ? d.via : actual.via;
      const modo = MODOS_COBRO.includes(d.modo) ? d.modo : null;
      const tipo = ['porcentaje', 'monto'].includes(d.tipo) ? d.tipo : null;
      const valor = Math.round(Number(d.valor));
      if (!modo || !tipo) throw fallar('invalid-argument', 'Revisá cómo querés cobrar');
      if (modo === 'sena' && tipo === 'porcentaje' && !(valor >= 5 && valor <= 100)) throw fallar('invalid-argument', 'La seña va del 5 al 100 % del precio');
      if (modo === 'sena' && tipo === 'monto' && !(valor >= 100 && valor <= 10000000)) throw fallar('invalid-argument', 'La seña tiene que ser de $100 o más');
      const alias = d.alias == null ? actual.alias : leerAlias(d.alias) ?? '';
      if (via === 'transferencia' && modo !== 'no' && !alias) {
        throw fallar('invalid-argument', 'Revisá el alias: tiene de 6 a 20 letras, números, puntos o guiones. El CBU o CVU tiene 22 números.');
      }
      if (via === 'mercadopago' && modo !== 'no' && !actual.conectado) throw fallar('failed-precondition', 'Primero conectá tu cuenta de Mercado Pago');
      const cobros = {
        ...actual,
        via,
        modo,
        tipo,
        valor: Number.isFinite(valor) ? valor : SENA_BASE.valor,
        devolver: d.devolver !== false,
        alias,
        titular: d.titular == null ? actual.titular : String(d.titular).trim().replace(/\s+/g, ' ').slice(0, 80),
        espera: ESPERAS.includes(d.espera) ? d.espera : actual.espera,
        recargo: d.recargo == null ? actual.recargo : d.recargo === true
      };
      await base(negocio.id).set({ cobros }, { merge: true });
      return { cobros };
    }
  };

  // La vuelta de Mercado Pago después de autorizar: guarda la cuenta y lleva al panel.
  async function alVolver({ code, state, error }) {
    let negocioId = null;
    try {
      const datos = JSON.parse(cofre.abrir(String(state ?? '')));
      negocioId = ID_VALIDO.test(datos.n) ? datos.n : null;
      if (!negocioId || !(datos.v > ahora())) throw new Error('El link para conectar venció');
      if (error || !code) throw new Error('No autorizaste la conexión');
      const negocio = await leerNegocio(negocioId);
      const r = await llamar(null, '/oauth/token', {
        metodo: 'POST',
        cuerpo: { client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', code: String(code), redirect_uri: vuelta() }
      });
      await guardarCuenta(negocio, { token: r.access_token, renovar: r.refresh_token, venceEn: r.expires_in, modo: 'cuenta' });
      return `${raiz()}/${negocioId}/panel/negocio?ver=senas&mp=ok`;
    } catch (e) {
      console.error('vuelta mercadopago', e);
      return negocioId ? `${raiz()}/${negocioId}/panel/negocio?ver=senas&mp=error` : `${raiz()}/`;
    }
  }

  return { conOAuth, cobrar, devolver, acreditar, recibirAviso, alVolver, operaciones };
}
