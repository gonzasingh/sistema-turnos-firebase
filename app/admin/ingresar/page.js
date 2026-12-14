import "../panel.css";
import { redirect } from "next/navigation";
import { negocioActual } from "@/lib/negocio";
import { sesionValida, claveConfigurada } from "@/lib/sesion";
import { modoDemo } from "@/lib/config";
import Logo from "@/componentes/Logo";
import FormIngreso from "@/componentes/panel/FormIngreso";

export const metadata = { title: "Ingresar al panel", robots: { index: false } };

export default async function Ingresar() {
  const negocio = await negocioActual();
  if (await sesionValida(negocio.slug)) redirect("/admin");
  const usaDemo = modoDemo && !process.env.ADMIN_CLAVE;

  return (
    <main className="ingreso">
      <div className="ingreso-caja">
        <div className="ingreso-marca">
          <Logo negocio={negocio} tamano="grande" />
          <div>
            <h1>{negocio.nombre}</h1>
            <p>Panel del negocio</p>
          </div>
        </div>
        <FormIngreso deshabilitado={!claveConfigurada()} />
        {usaDemo && (
          <p className="ingreso-pista">
            Estás en modo demo. La clave es <span className="mono">demo</span>.
          </p>
        )}
        <p className="ingreso-pista">
          <a href="/">Ir a la página de reservas</a>
        </p>
      </div>
    </main>
  );
}
