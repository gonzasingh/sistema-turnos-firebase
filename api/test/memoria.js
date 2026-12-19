// Firestore en memoria para las pruebas: lo que usan compartido/ y api/ (consultas, lotes, transacciones).
export class Timestamp {
  constructor(ms) {
    this.ms = ms
  }
  static now() {
    return new Timestamp(Date.now())
  }
  static fromMillis(ms) {
    return new Timestamp(ms)
  }
  static fromDate(fecha) {
    return new Timestamp(fecha.getTime())
  }
  toMillis() {
    return this.ms
  }
  toDate() {
    return new Date(this.ms)
  }
  valueOf() {
    return this.ms
  }
}

class Operacion {
  constructor(tipo, valor) {
    this.tipo = tipo
    this.valor = valor
  }
}

export const FieldValue = {
  serverTimestamp: () => new Operacion('ahora'),
  increment: (n) => new Operacion('sumar', n),
  arrayUnion: (...valores) => new Operacion('unir', valores),
  delete: () => new Operacion('borrar'),
}

const esMapa = (v) =>
  v !== null && typeof v === 'object' && ![Array, Date, Timestamp, Operacion].some((tipo) => v instanceof tipo)

const copiar = (v) => {
  if (v instanceof Date) return new Timestamp(v.getTime())
  if (Array.isArray(v)) return v.map(copiar)
  if (esMapa(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copiar(x)]))
  return v
}

const resolver = (valor, previo) => {
  if (!(valor instanceof Operacion)) return copiar(valor)
  if (valor.tipo === 'ahora') return Timestamp.now()
  if (valor.tipo === 'sumar') return (Number(previo) || 0) + valor.valor
  if (valor.tipo === 'unir') return [...(Array.isArray(previo) ? previo : []), ...copiar(valor.valor)]
  return undefined
}

const aplicar = (destino, cambios, profundo) => {
  Object.entries(cambios).forEach(([clave, valor]) => {
    if (esMapa(valor) && profundo) {
      destino[clave] = aplicar(esMapa(destino[clave]) ? destino[clave] : {}, valor, true)
      return
    }
    const nuevo = esMapa(valor) ? aplicar({}, valor, true) : resolver(valor, destino[clave])
    if (nuevo === undefined) delete destino[clave]
    else destino[clave] = nuevo
  })
  return destino
}

const enRuta = (objeto, ruta) => ruta.split('.').reduce((v, k) => v?.[k], objeto)

const errorDe = (codigo, mensaje) => Object.assign(new Error(mensaje), { code: codigo })

const comparar = (a, b) => {
  const x = a instanceof Timestamp ? a.ms : a
  const y = b instanceof Timestamp ? b.ms : b
  return x < y ? -1 : x > y ? 1 : 0
}

const aComparable = (v) => (v instanceof Date ? new Timestamp(v.getTime()) : v)

const FILTROS = {
  '==': (a, b) => comparar(a ?? null, b) === 0,
  '<': (a, b) => a != null && comparar(a, b) < 0,
  '<=': (a, b) => a != null && comparar(a, b) <= 0,
  '>': (a, b) => a != null && comparar(a, b) > 0,
  '>=': (a, b) => a != null && comparar(a, b) >= 0,
  in: (a, b) => b.includes(a),
}

let serie = 0
const idNuevo = () => `${Date.now().toString(36)}${(serie += 1).toString(36).padStart(4, '0')}`

export function crearMemoria(inicial = {}) {
  const documentos = new Map(Object.entries(inicial).map(([ruta, datos]) => [ruta, copiar(datos)]))
  const oyentes = new Set()
  let avisoPendiente = false

  const avisar = () => {
    if (avisoPendiente) return
    avisoPendiente = true
    queueMicrotask(() => {
      avisoPendiente = false
      ;[...oyentes].forEach((oyente) => oyente())
    })
  }

  const poner = (ruta, datos, opciones = {}) => {
    const base = opciones.merge || opciones.mergeFields ? copiar(documentos.get(ruta) ?? {}) : {}
    documentos.set(ruta, aplicar(base, datos, Boolean(opciones.merge)))
    avisar()
  }

  const actualizar = (ruta, cambios) => {
    if (!documentos.has(ruta)) throw errorDe('not-found', 'No existe el documento')
    const datos = copiar(documentos.get(ruta))
    Object.entries(cambios).forEach(([clave, valor]) => {
      const pasos = clave.split('.')
      const ultimo = pasos.pop()
      const destino = pasos.reduce((v, k) => (v[k] = esMapa(v[k]) ? v[k] : {}), datos)
      aplicar(destino, { [ultimo]: valor }, false)
    })
    documentos.set(ruta, datos)
    avisar()
  }

  const borrar = (ruta) => {
    documentos.delete(ruta)
    avisar()
  }

  const crearEn = (ruta, datos) => {
    if (documentos.has(ruta)) throw errorDe('already-exists', 'Ya existe el documento')
    poner(ruta, datos)
  }

  const escuchar = (leer, cb) => {
    let anterior
    const emitir = () => {
      const { huella, valor } = leer()
      if (huella === anterior) return
      anterior = huella
      cb(valor)
    }
    oyentes.add(emitir)
    queueMicrotask(() => oyentes.has(emitir) && emitir())
    return () => oyentes.delete(emitir)
  }

  const huellaDe = (snaps) => JSON.stringify(snaps.map((s) => [s.id, s.exists && s.data()]))

  const documento = (ruta) => {
    const ref = {
      path: ruta,
      id: ruta.split('/').pop(),
      get parent() {
        const partes = ruta.split('/')
        return { id: partes.at(-2), path: partes.slice(0, -1).join('/'), parent: partes.length > 2 ? documento(partes.slice(0, -2).join('/')) : null }
      },
      collection: (nombre) => coleccion(`${ruta}/${nombre}`),
      leer: () => {
        const datos = documentos.get(ruta)
        return {
          id: ref.id,
          ref,
          exists: datos !== undefined,
          data: () => (datos === undefined ? undefined : copiar(datos)),
        }
      },
      get: async () => ref.leer(),
      set: async (datos, opciones) => poner(ruta, datos, opciones),
      update: async (cambios) => actualizar(ruta, cambios),
      create: async (datos) => crearEn(ruta, datos),
      delete: async () => borrar(ruta),
      onSnapshot: (cb) =>
        escuchar(() => {
          const snap = ref.leer()
          return { huella: huellaDe([snap]), valor: snap }
        }, cb),
    }
    return ref
  }

  const consulta = (ruta, filtros = [], orden = null, tope = null, grupo = false) => {
    const leer = () => {
      const prefijo = `${ruta}/`
      const enGrupo = (r) => {
        const partes = r.split('/')
        return partes.length % 2 === 0 && partes.at(-2) === ruta
      }
      let docs = [...documentos.keys()]
        .filter((r) => (grupo ? enGrupo(r) : r.startsWith(prefijo) && !r.slice(prefijo.length).includes('/')))
        .map((r) => documento(r).leer())
        .filter((s) => filtros.every(([campo, op, valor]) => FILTROS[op](enRuta(s.data(), campo), valor)))
      if (orden) {
        docs = docs.filter((s) => enRuta(s.data(), orden[0]) != null)
        docs.sort(
          (a, b) => comparar(enRuta(a.data(), orden[0]), enRuta(b.data(), orden[0])) * (orden[1] === 'desc' ? -1 : 1),
        )
      }
      if (tope) docs = docs.slice(0, tope)
      return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn) => docs.forEach(fn) }
    }
    return {
      path: ruta,
      esConsulta: true,
      leer,
      get: async () => leer(),
      where: (campo, op, valor) => consulta(ruta, [...filtros, [campo, op, aComparable(valor)]], orden, tope, grupo),
      orderBy: (campo, sentido = 'asc') => consulta(ruta, filtros, [campo, sentido], tope, grupo),
      limit: (n) => consulta(ruta, filtros, orden, n, grupo),
      count: () => ({ get: async () => ({ data: () => ({ count: leer().size }) }) }),
      onSnapshot: (cb) =>
        escuchar(() => {
          const valor = leer()
          return { huella: huellaDe(valor.docs), valor }
        }, cb),
    }
  }

  const coleccion = (ruta) => ({
    ...consulta(ruta),
    id: ruta.split('/').pop(),
    doc: (id = idNuevo()) => documento(`${ruta}/${id}`),
    add: async (datos) => {
      const ref = documento(`${ruta}/${idNuevo()}`)
      poner(ref.path, datos)
      return ref
    },
  })

  const lote = () => {
    const pasos = []
    const api = {
      set: (ref, datos, opciones) => (pasos.push(() => poner(ref.path, datos, opciones)), api),
      update: (ref, cambios) => (pasos.push(() => actualizar(ref.path, cambios)), api),
      create: (ref, datos) => (pasos.push(() => crearEn(ref.path, datos)), api),
      delete: (ref) => (pasos.push(() => borrar(ref.path)), api),
      commit: async () => {
        const respaldo = new Map(documentos)
        try {
          pasos.forEach((paso) => paso())
        } catch (e) {
          documentos.clear()
          respaldo.forEach((v, k) => documentos.set(k, v))
          throw e
        }
      },
    }
    return api
  }

  let turno = Promise.resolve()
  const transaccion = (fn) => {
    const resultado = turno.then(async () => {
      const pasos = lote()
      const tx = {
        get: async (ref) => ref.leer(),
        getAll: async (...refs) => refs.map((ref) => ref.leer()),
        set: pasos.set,
        update: pasos.update,
        create: pasos.create,
        delete: pasos.delete,
      }
      const valor = await fn(tx)
      await pasos.commit()
      return valor
    })
    turno = resultado.catch(() => {})
    return resultado
  }

  return {
    doc: documento,
    collection: coleccion,
    collectionGroup: (nombre) => consulta(nombre, [], null, null, true),
    batch: lote,
    runTransaction: transaccion,
    recursiveDelete: async (ref) => {
      ;[...documentos.keys()]
        .filter((r) => r === ref.path || r.startsWith(`${ref.path}/`))
        .forEach((r) => documentos.delete(r))
      avisar()
    },
    volcar: () => Object.fromEntries(documentos),
  }
}

export function crearCuentas(inicial = []) {
  const cuentas = new Map(inicial.map((c) => [c.uid, { ...c }]))
  const buscar = (email) => [...cuentas.values()].find((c) => c.email === String(email).toLowerCase())
  return {
    buscar,
    async getUserByEmail(email) {
      const cuenta = buscar(email)
      if (!cuenta) throw errorDe('auth/user-not-found', 'No existe la cuenta')
      return cuenta
    },
    async createUser({ email, password, displayName }) {
      if (buscar(email)) throw errorDe('auth/email-already-in-use', 'Ya existe la cuenta')
      const cuenta = { uid: idNuevo(), email: email.toLowerCase(), password, displayName }
      cuentas.set(cuenta.uid, cuenta)
      return cuenta
    },
    async deleteUser(uid) {
      if (!cuentas.delete(uid)) throw errorDe('auth/user-not-found', 'No existe la cuenta')
    },
    async updateUser(uid, cambios) {
      Object.assign(cuentas.get(uid), cambios)
    },
  }
}
