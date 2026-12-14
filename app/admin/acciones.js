"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { db } from "@/lib/datos";
import { negocioActual } from "@/lib/negocio";
import { exigirSesion, abrirSesion, cerrarSesion, claveCorrecta, claveConfigurada } from "@/lib/sesion";
import { cancelar, reprogramar, reservarDesdePanel, procesarRecordatorios, reintentarRecordatorio } from "@/lib/reservas";
import { enZona } from "@/lib/fechas";
import { normalizarTelefono } from "@/lib/telefono";

const texto = (fd, k, max = 120) => String(fd.get(k) ?? "").trim().slice(0, max);
const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const esHora = (v) => /^\d{2}:\d{2}$/.test(v);

function despues(config) {
  after(() => procesarRecordatorios(config).catch((e) => console.error(e)));
}

export async function ingresar(_, fd) {
  const config = await negocioActual();
  if (!claveConfigurada()) return { error: "Falta configurar ADMIN_CLAVE en las variables de entorno." };
  if (!claveCorrecta(texto(fd, "clave", 200))) return { error: "Clave incorrecta" };
  await abrirSesion(config.slug);
  redirect("/admin");
}

export async function salir() {
  await cerrarSesion();
  redirect("/admin/ingresar");
}

export async function cambiarEstado(fd) {
  const config = await exigirSesion();
  const turno = await db.turno(config.slug, texto(fd, "id", 40));
  if (!turno) return;
  const estado = texto(fd, "estado", 20);
  if (estado === "cancelado") {
    if (turno.estado !== "cancelado") {
      if (fd.get("avisar")) {
        await cancelar(config, turno, { porCliente: false });
        despues(config);
      } else {
        await db.actualizarTurno(config.slug, turno.id, { estado: "cancelado" });
        await db.cancelarRecordatorios(config.slug, turno.id);
      }
    }
  } else if (["confirmado", "completado", "ausente"].includes(estado)) {
    await db.actualizarTurno(config.slug, turno.id, { estado });
  }
  refresh();
}

export async function moverTurno(_, fd) {
  const config = await exigirSesion();
  const turno = await db.turno(config.slug, texto(fd, "id", 40));
  if (!turno) return { error: "No encontramos el turno" };
  const fecha = texto(fd, "fecha", 10);
  const hora = texto(fd, "hora", 5);
  if (!esFecha(fecha) || !esHora(hora)) return { error: "Completá fecha y hora" };
  try {
    await reprogramar(config, turno, {
      inicio: enZona(fecha, hora, config.zonaHoraria),
      profesionalId: texto(fd, "profesional_id", 40) || turno.profesional_id,
      porCliente: false,
      forzar: true,
    });
  } catch (e) {
    if (e.code === "OCUPADO") return { error: "Se superpone con otro turno de esa persona" };
    throw e;
  }
  despues(config);
  refresh();
  return { ok: `Movido al ${fecha.split("-").reverse().slice(0, 2).join("/")} a las ${hora}` };
}

export async function crearTurno(_, fd) {
  const config = await exigirSesion();
  const fecha = texto(fd, "fecha", 10);
  const hora = texto(fd, "hora", 5);
  const valores = Object.fromEntries(["nombre", "telefono", "detalle", "servicio_id", "profesional_id", "fecha", "hora"].map((k) => [k, texto(fd, k)]));
  if (!esFecha(fecha) || !esHora(hora)) return { errores: { hora: "Completá fecha y hora" }, valores };
  const r = await reservarDesdePanel(config, {
    servicioId: texto(fd, "servicio_id", 40),
    profesionalId: texto(fd, "profesional_id", 40),
    inicio: enZona(fecha, hora, config.zonaHoraria),
    cliente: { nombre: valores.nombre, telefono: valores.telefono, detalle: valores.detalle },
    avisar: Boolean(fd.get("avisar")),
  });
  if (!r.ok) return { errores: r.errores, valores };
  despues(config);
  redirect(`/admin?fecha=${fecha}&turno=${r.turno.id}`);
}

export async function guardarProfesional(fd) {
  const config = await exigirSesion();
  const nombre = texto(fd, "nombre", 60);
  if (!nombre) return;
  const id = texto(fd, "id", 40);
  await db.guardarProfesional(config.slug, {
    ...(id ? { id } : {}),
    nombre,
    activo: id ? fd.get("activo") === "on" : true,
  });
  refresh();
}

export async function guardarServicio(fd) {
  const config = await exigirSesion();
  const nombre = texto(fd, "nombre", 80);
  const duracion = Math.round(Number(fd.get("duracion")));
  if (!nombre || !(duracion >= 5 && duracion <= 600)) return;
  const precioCrudo = texto(fd, "precio", 20).replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", ".");
  const id = texto(fd, "id", 40);
  await db.guardarServicio(config.slug, {
    ...(id ? { id } : {}),
    nombre,
    duracion,
    precio: precioCrudo ? Number(precioCrudo) : null,
    activo: id ? fd.get("activo") === "on" : true,
  });
  refresh();
}

export async function guardarHorarios(_, fd) {
  const config = await exigirSesion();
  let filas;
  try {
    filas = JSON.parse(String(fd.get("filas") || "[]"));
  } catch {
    return { error: "No pudimos leer los horarios" };
  }
  const limpias = [];
  for (const f of filas) {
    if (!(f.dia >= 0 && f.dia <= 6) || !esHora(f.desde) || !esHora(f.hasta)) return { error: "Revisá los horarios: hay uno incompleto" };
    if (f.hasta <= f.desde) return { error: `En ${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][f.dia]} hay una franja que termina antes de empezar` };
    limpias.push({ dia: Number(f.dia), desde: f.desde, hasta: f.hasta });
  }
  const profesionales = await db.profesionales(config.slug, { todos: true });
  const destino = fd.get("todos") ? profesionales.map((p) => p.id) : [texto(fd, "profesional_id", 40)];
  for (const id of destino) {
    if (profesionales.some((p) => p.id === id)) await db.reemplazarHorarios(config.slug, id, limpias);
  }
  refresh();
  return { ok: destino.length > 1 ? "Guardado para todo el equipo" : "Horarios guardados" };
}

export async function crearBloqueo(_, fd) {
  const config = await exigirSesion();
  const desdeF = texto(fd, "desde_fecha", 10);
  const hastaF = texto(fd, "hasta_fecha", 10) || desdeF;
  const desdeH = texto(fd, "desde_hora", 5) || "00:00";
  const hastaH = texto(fd, "hasta_hora", 5) || "23:59";
  if (!esFecha(desdeF) || !esFecha(hastaF)) return { error: "Elegí desde qué día" };
  const desde = enZona(desdeF, desdeH, config.zonaHoraria);
  const hasta = enZona(hastaF, hastaH, config.zonaHoraria);
  if (hasta <= desde) return { error: "El final tiene que ser después del inicio" };
  await db.crearBloqueo(config.slug, {
    profesional_id: texto(fd, "profesional_id", 40) || null,
    desde: desde.toISOString(),
    hasta: hasta.toISOString(),
    motivo: texto(fd, "motivo", 80) || null,
  });
  refresh();
  return { ok: "Bloqueo agregado" };
}

export async function borrarBloqueo(fd) {
  const config = await exigirSesion();
  await db.borrarBloqueo(config.slug, texto(fd, "id", 40));
  refresh();
}

export async function guardarCliente(_, fd) {
  const config = await exigirSesion();
  const id = texto(fd, "id", 40);
  const actual = await db.cliente(config.slug, id);
  if (!actual) return { error: "No encontramos al cliente" };
  const telefono = normalizarTelefono(texto(fd, "telefono", 30), config.telefono) || actual.telefono;
  const otro = telefono !== actual.telefono ? await db.clientePorTelefono(config.slug, telefono) : null;
  if (otro) return { error: `Ese número ya es de ${otro.nombre}` };
  await db.guardarCliente(config.slug, {
    id,
    nombre: texto(fd, "nombre", 80) || actual.nombre,
    telefono,
    email: texto(fd, "email", 120) || null,
    notas: texto(fd, "notas", 1000) || null,
  });
  refresh();
  return { ok: "Guardado" };
}

export async function reintentar(fd) {
  const config = await exigirSesion();
  await reintentarRecordatorio(config, texto(fd, "id", 40));
  await procesarRecordatorios(config);
  refresh();
}

export async function procesarAhora() {
  const config = await exigirSesion();
  await procesarRecordatorios(config, 50);
  refresh();
}
