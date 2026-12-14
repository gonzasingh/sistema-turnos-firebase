"use server";

import { after } from "next/server";
import { cookies } from "next/headers";
import { negocioActual } from "@/lib/negocio";
import { modoDemo, negocioPorSlug } from "@/lib/config";
import { db } from "@/lib/datos";
import { disponibilidad, reservar, cancelar, reprogramar, puedeModificar, procesarRecordatorios } from "@/lib/reservas";

const esId = (v) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const esFecha = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

export async function consultarDisponibilidad({ servicioId, profesionalId }) {
  const config = await negocioActual();
  if (!esId(servicioId)) return { dias: [] };
  const { dias } = await disponibilidad(config, {
    servicioId,
    profesionalId: esId(profesionalId) ? profesionalId : null,
  });
  return { dias };
}

export async function confirmarReserva(datos) {
  const config = await negocioActual();
  if (datos?.empresa) return { ok: false, errores: { general: "No pudimos tomar la reserva" } };
  if (!esId(datos?.servicioId) || !esFecha(datos?.inicio)) {
    return { ok: false, errores: { general: "Elegí servicio, día y horario" } };
  }
  const resultado = await reservar(config, {
    servicioId: datos.servicioId,
    profesionalId: esId(datos.profesionalId) ? datos.profesionalId : null,
    inicio: datos.inicio,
    cliente: datos.cliente || {},
  });
  if (resultado.ok) {
    after(() => procesarRecordatorios(config).catch((e) => console.error(e)));
    return { ok: true, codigo: resultado.codigo };
  }
  return resultado;
}

async function turnoEditable(codigo) {
  const config = await negocioActual();
  const turno = typeof codigo === "string" ? await db.turnoPorCodigo(config.slug, codigo) : null;
  if (!turno) return { config, error: "No encontramos ese turno" };
  if (!puedeModificar(config, turno)) return { config, error: "Este turno ya no se puede cambiar desde acá. Escribinos por WhatsApp." };
  return { config, turno };
}

export async function disponibilidadParaReprogramar({ codigo, profesionalId }) {
  const { config, turno, error } = await turnoEditable(codigo);
  if (error) return { dias: [], error };
  const { dias } = await disponibilidad(config, {
    servicioId: turno.servicio_id,
    profesionalId: esId(profesionalId) ? profesionalId : null,
    ignorarTurnoId: turno.id,
  });
  return { dias };
}

export async function cancelarMiTurno(codigo) {
  const { config, turno, error } = await turnoEditable(codigo);
  if (error) return { ok: false, error };
  await cancelar(config, turno, { porCliente: true });
  after(() => procesarRecordatorios(config).catch((e) => console.error(e)));
  return { ok: true };
}

export async function reprogramarMiTurno({ codigo, inicio, profesionalId }) {
  const { config, turno, error } = await turnoEditable(codigo);
  if (error) return { ok: false, error };
  if (!esFecha(inicio)) return { ok: false, error: "Elegí un día y horario" };
  try {
    await reprogramar(config, turno, { inicio, profesionalId: esId(profesionalId) ? profesionalId : null, porCliente: true });
  } catch (e) {
    if (e.code === "OCUPADO") return { ok: false, ocupado: true, error: "Ese horario se acaba de ocupar. Elegí otro." };
    throw e;
  }
  after(() => procesarRecordatorios(config).catch((e) => console.error(e)));
  return { ok: true };
}

export async function elegirNegocio(slug) {
  if (!modoDemo || !negocioPorSlug(slug)) return { ok: false };
  (await cookies()).set("negocio", slug, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  return { ok: true };
}
