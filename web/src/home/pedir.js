// La página principal no carga Firebase: el pedido va directo a la API.
export async function pedirTurnero(pedido) {
  if (import.meta.env.VITE_DEMO) return (await import('../datos/demo.js')).datos.pedirTurnero(pedido);
  let respuesta;
  try {
    respuesta = await fetch('/api/pedirTurnero', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: pedido }) });
  } catch {
    throw new Error('Sin conexión. Revisá internet y probá de nuevo.');
  }
  const cuerpo = await respuesta.json().catch(() => null);
  if (respuesta.ok) return cuerpo?.result;
  const mensaje = cuerpo?.error?.message;
  throw new Error(mensaje && mensaje !== 'INTERNAL' ? mensaje : 'No pudimos guardar tu pedido. Probá de nuevo en un rato.');
}
