import Link from "next/link";
import { RotateCcw, Send } from "lucide-react";
import { exigirSesion } from "@/lib/sesion";
import { db } from "@/lib/datos";
import { partes } from "@/lib/fechas";
import { mostrarTelefono } from "@/lib/telefono";
import { proveedorWhatsapp, proveedorEmail } from "@/lib/envios";
import { reintentar, procesarAhora } from "@/app/admin/acciones";
import { Insignia } from "@/componentes/panel/Insignia";
import { nombreTipo } from "@/componentes/panel/DetalleTurno";
import BotonGuardar from "@/componentes/panel/BotonGuardar";

export const metadata = { title: "Recordatorios" };

const filtros = [
  { valor: "", texto: "Todos" },
  { valor: "pendiente", texto: "Programados" },
  { valor: "enviado", texto: "Enviados" },
  { valor: "fallido", texto: "Con error" },
];

const proveedores = { twilio: "Twilio", meta: "WhatsApp Cloud API", consola: "Modo prueba" };

export default async function Recordatorios({ searchParams }) {
  const negocio = await exigirSesion();
  const { estado = "" } = await searchParams;
  const elegido = filtros.some((f) => f.valor === estado) ? estado : "";
  const [crudo, fallidos] = await Promise.all([
    db.recordatorios(negocio.slug, { estado: elegido || undefined, limite: 150 }),
    db.recordatorios(negocio.slug, { estado: "fallido", limite: 100 }),
  ]);
  const lista = elegido === "pendiente" ? [...crudo].reverse() : crudo;
  const tz = negocio.zonaHoraria;
  const proveedor = proveedorWhatsapp();
  const fecha = (iso) => {
    const p = partes(iso, tz);
    return `${String(p.dia).padStart(2, "0")}/${String(p.mes).padStart(2, "0")} ${p.hora}`;
  };

  return (
    <>
      <header className="cabecera">
        <div>
          <h1>Recordatorios</h1>
          <p>Confirmaciones, avisos y recordatorios por WhatsApp. Si un envío falla, se reintenta solo hasta 5 veces.</p>
        </div>
        <div className="cabecera-acciones">
          <span className="estado-proveedor">
            <Insignia estado={proveedor === "consola" ? "ausente" : "enviado"} texto={proveedores[proveedor]} />
            {proveedorEmail() === "resend" && <Insignia estado="enviado" texto="Email activo" />}
          </span>
          <form action={procesarAhora}>
            <BotonGuardar className="boton">
              <Send className="icono" aria-hidden="true" />
              Enviar pendientes ahora
            </BotonGuardar>
          </form>
        </div>
      </header>

      {proveedor === "consola" && (
        <p className="aviso" style={{ marginBottom: 16 }}>
          Todavía no hay un proveedor de WhatsApp conectado: los mensajes se registran acá y en la consola del servidor, pero no salen. Configurá
          Twilio o WhatsApp Cloud API en las variables de entorno.
        </p>
      )}

      <nav className="filtros" aria-label="Filtrar por estado">
        {filtros.map((f) => (
          <Link key={f.valor} href={f.valor ? `/admin/recordatorios?estado=${f.valor}` : "/admin/recordatorios"} aria-current={f.valor === elegido ? "true" : undefined} scroll={false}>
            {f.texto}
            {f.valor === "fallido" && fallidos.length > 0 && <span className="contador">{fallidos.length}</span>}
          </Link>
        ))}
      </nav>

      {lista.length === 0 ? (
        <div className="vacio">
          <strong>No hay mensajes {elegido ? "con este estado" : "todavía"}</strong>
          <p>Se generan solos con cada reserva.</p>
        </div>
      ) : (
        <div className="tabla-envoltorio">
          <table className="tabla">
            <thead>
              <tr>
                <th scope="col">Cuándo</th>
                <th scope="col">Mensaje</th>
                <th scope="col">Para</th>
                <th scope="col">Estado</th>
                <th scope="col"><span className="oculto">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((r) => {
                const paraNegocio = r.tipo === "aviso_negocio";
                return (
                  <tr key={r.id}>
                    <td className="mono" style={{ whiteSpace: "nowrap" }}>{fecha(r.enviado_en || r.enviar_en)}</td>
                    <td>
                      <details className="detalles-mensaje">
                        <summary>
                          <span style={{ color: "var(--texto)", fontWeight: 560 }}>{nombreTipo(r.tipo)}</span>
                          {r.canal === "email" ? " · email" : ""}
                          {r.turno && (
                            <span className="apagado">
                              {" "}· turno {fecha(r.turno.inicio)}
                            </span>
                          )}
                        </summary>
                        <p className="mensaje-texto">{r.mensaje}</p>
                      </details>
                      {r.ultimo_error && <p className="mensaje-error" style={{ fontSize: 12.5, marginTop: 4 }}>{r.ultimo_error}</p>}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {paraNegocio ? "El negocio" : r.turno?.cliente?.nombre || "Cliente"}
                      <span className="mono apagado" style={{ display: "block", fontSize: 12.5 }}>
                        {r.canal === "email" ? r.destino : mostrarTelefono(r.destino)}
                      </span>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Insignia estado={r.estado} />
                      {r.intentos > 1 && <span className="apagado" style={{ display: "block", fontSize: 12 }}>{r.intentos} intentos</span>}
                    </td>
                    <td>
                      {r.estado === "fallido" && (
                        <form action={reintentar}>
                          <input type="hidden" name="id" value={r.id} />
                          <BotonGuardar className="boton boton-chico">
                            <RotateCcw className="icono" aria-hidden="true" />
                            Reintentar
                          </BotonGuardar>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
