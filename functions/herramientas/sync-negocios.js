import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HORARIO_BASE } from '../../compartido/negocio.js';

initializeApp();
const db = getFirestore();
const carpeta = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'negocios');
const pedidos = process.argv.slice(2);

const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.json'));
for (const archivo of archivos) {
  const config = JSON.parse(readFileSync(join(carpeta, archivo), 'utf8'));
  if (pedidos.length && !pedidos.includes(config.id)) continue;
  const { inicial, logo, ...datos } = config;
  const ref = db.doc(`negocios/${config.id}`);
  // Solo completa lo que falta: lo que el dueño o el administrador hayan cambiado no se pisa.
  const completo = {
    ...datos,
    horario: inicial?.horario ?? HORARIO_BASE,
    ...(logo ? { logoSvg: readFileSync(join(carpeta, 'logos', logo), 'utf8') } : {})
  };
  const actual = (await ref.get()).data() ?? {};
  const faltan = Object.fromEntries(Object.entries(completo).filter(([clave]) => actual[clave] === undefined));
  if (Object.keys(faltan).length) await ref.set({ ...faltan, actualizado: FieldValue.serverTimestamp() }, { merge: true });

  const servicios = await ref.collection('servicios').limit(1).get();
  const equipo = await ref.collection('equipo').limit(1).get();
  const lote = db.batch();
  if (servicios.empty) {
    inicial?.servicios?.forEach((s, i) => lote.set(ref.collection('servicios').doc(s.id), { precio: null, activo: true, orden: i, ...s }));
  }
  if (equipo.empty) {
    inicial?.equipo?.forEach((p, i) =>
      lote.set(ref.collection('equipo').doc(p.id), { activo: true, orden: i, servicios: [], horario: inicial.horario, ...p })
    );
  }
  await lote.commit();
  console.log(`${config.id}: ${Object.keys(faltan).length ? `completado (${Object.keys(faltan).join(', ')})` : 'sin cambios en la ficha'}${servicios.empty ? ', servicios cargados' : ''}${equipo.empty ? ', equipo cargado' : ''}`);
}
