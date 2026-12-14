import { timingSafeEqual, createHash } from "node:crypto";
import { negocioPorSlug, slugPorDefecto } from "@/lib/config";
import { procesarRecordatorios } from "@/lib/reservas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function autorizado(request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return false;
  const recibido = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const a = createHash("sha256").update(recibido).digest();
  const b = createHash("sha256").update(secreto).digest();
  return timingSafeEqual(a, b);
}

async function procesar(request) {
  if (!autorizado(request)) return Response.json({ error: "No autorizado" }, { status: 401 });
  const config = negocioPorSlug(slugPorDefecto());
  const resultado = await procesarRecordatorios(config, 40);
  return Response.json(resultado);
}

export const GET = procesar;
export const POST = procesar;
