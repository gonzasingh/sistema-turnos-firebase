// Lo mínimo de Firestore que usa compartido/reservas.js, para probarlo sin tocar datos reales.
const COMPARAR = { '==': (a, b) => a === b, '>=': (a, b) => a >= b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '<': (a, b) => a < b };

export function baseEnMemoria(inicial = {}) {
  const datos = new Map(Object.entries(inicial));
  let serie = 0;

  const doc = (ruta) => ({
    id: ruta.split('/').at(-1),
    ruta,
    collection: (nombre) => collection(`${ruta}/${nombre}`),
    get: async () => snapDoc(ruta),
    set: async (valor) => datos.set(ruta, valor),
    update: async (valor) => datos.set(ruta, { ...datos.get(ruta), ...valor }),
    delete: async () => datos.delete(ruta)
  });
  const snapDoc = (ruta) => ({ id: ruta.split('/').at(-1), ref: doc(ruta), exists: datos.has(ruta), data: () => datos.get(ruta) });

  function consulta(ruta, filtros) {
    return {
      where: (campo, op, valor) => consulta(ruta, [...filtros, [campo, op, valor]]),
      get: async () => ({
        docs: [...datos.keys()]
          .filter((k) => k.startsWith(`${ruta}/`) && !k.slice(ruta.length + 1).includes('/'))
          .filter((k) => filtros.every(([c, op, v]) => COMPARAR[op](datos.get(k)[c], v)))
          .map(snapDoc)
      })
    };
  }
  const contar = (ruta) => ({ get: async () => ({ data: () => ({ count: [...datos.keys()].filter((k) => k.startsWith(`${ruta}/`)).length }) }) });
  const collection = (ruta) => ({ ...consulta(ruta, []), count: () => contar(ruta), doc: (id) => doc(`${ruta}/${id ?? `auto${++serie}`}`) });

  const tx = {
    get: async (algo) => algo.get(),
    getAll: async (...refs) => refs.map((r) => snapDoc(r.ruta)),
    create: (ref, valor) => {
      if (datos.has(ref.ruta)) throw new Error(`Ya existe ${ref.ruta}`);
      datos.set(ref.ruta, valor);
    },
    set: (ref, valor) => datos.set(ref.ruta, { ...datos.get(ref.ruta), ...valor }),
    update: (ref, valor) => datos.set(ref.ruta, { ...datos.get(ref.ruta), ...valor }),
    delete: (ref) => datos.delete(ref.ruta)
  };

  return { collection, doc, runTransaction: (fn) => fn(tx), datos };
}
