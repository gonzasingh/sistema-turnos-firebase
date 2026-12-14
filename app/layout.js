import "@fontsource-variable/onest";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { negocioActual } from "@/lib/negocio";
import { variablesTema } from "@/lib/tema";

export async function generateMetadata() {
  const n = await negocioActual();
  return {
    title: { default: `Turnos · ${n.nombre}`, template: `%s · ${n.nombre}` },
    description: `Reservá tu turno en ${n.nombre}. ${n.descripcion || ""}`.trim(),
    icons: n.logo ? { icon: n.logo } : undefined,
  };
}

export async function generateViewport() {
  const n = await negocioActual();
  return {
    themeColor: n.tema.modo === "claro" ? "#fbfafa" : "#0a090b",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }) {
  const n = await negocioActual();
  return (
    <html lang="es-AR" data-modo={n.tema.modo} style={variablesTema(n.tema)}>
      <body>{children}</body>
    </html>
  );
}
