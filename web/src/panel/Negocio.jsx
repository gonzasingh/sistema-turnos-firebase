import { useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { achicarImagen } from '../imagen.js';
import { aplicarTema } from '../tema.js';
import { Aviso, Boton, Campo, Icono, Logo, Segmentado, useAvisos } from '../ui/index.jsx';
import { Encabezado, Seccion } from './comun.jsx';
import { normalizarTelefono } from '../../../compartido/telefono.js';

const COLORES = ['#C8A24A', '#B3261E', '#D8571F', '#2E7D32', '#00796B', '#1565C0', '#4F5B93', '#7B1FA2', '#AD1457', '#455A64'];

const formularioDe = (n) => ({
  nombre: n.nombre ?? '',
  direccion: n.direccion ?? '',
  numero: n.whatsapp?.numero ?? '',
  marca: n.colores.marca,
  tema: n.colores.tema,
  logo: n.logo
});

export default function Negocio() {
  const { negocio } = useOutletContext();
  const avisar = useAvisos();
  const [form, setForm] = useState(() => formularioDe(negocio));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const guardados = useRef(negocio.colores);
  guardados.current = negocio.colores;

  // Los colores se ven mientras se eligen; al salir sin guardar vuelven los anteriores.
  useEffect(() => aplicarTema({ marca: form.marca, tema: form.tema }), [form.marca, form.tema]);
  useEffect(() => () => aplicarTema(guardados.current), []);

  const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));

  const elegirLogo = async (ev) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = '';
    if (!archivo) return;
    try {
      cambiar('logo', await achicarImagen(archivo, { lado: 256, maximo: 180000 }));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const guardar = async (ev) => {
    ev.preventDefault();
    const nombre = form.nombre.trim();
    if (!nombre) return setError('Escribí el nombre del negocio');
    const numero = form.numero.trim() ? normalizarTelefono(form.numero, negocio.pais ?? '54') : '';
    if (form.numero.trim() && !numero) return setError('Revisá el número de WhatsApp. Ejemplo: 383 415 2233');
    setError(null);
    setGuardando(true);
    try {
      await datos.guardarNegocio(negocio.id, {
        nombre,
        direccion: form.direccion.trim(),
        'whatsapp.numero': numero,
        colores: { marca: form.marca, tema: form.tema },
        ...(form.logo !== negocio.logo ? { logo: form.logo } : {})
      });
      setForm((f) => ({ ...f, nombre, numero }));
      avisar('Guardado', { icono: 'check_circle' });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  const link = `${location.origin}/${negocio.id}`;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      avisar('Link copiado', { icono: 'content_copy' });
    } catch {
      avisar('No se pudo copiar. Seleccionalo a mano.', { tono: 'error' });
    }
  };

  return (
    <div className="pagina ficha-negocio">
      <Encabezado titulo="Mi negocio" detalle="Cómo te ven tus clientes al sacar un turno">
        <Boton variante="tonal" tam="c" icono="content_copy" onClick={copiar}>
          Copiar mi link
        </Boton>
      </Encabezado>

      <form className="formulario" onSubmit={guardar} noValidate>
        <Campo etiqueta="Nombre del negocio" value={form.nombre} onChange={(e) => cambiar('nombre', e.target.value)} maxLength={80} />
        <Campo etiqueta="Dirección del local" icono="location_on" value={form.direccion} onChange={(e) => cambiar('direccion', e.target.value)} maxLength={160} />
        <Campo
          etiqueta="Número de WhatsApp"
          icono="call"
          type="tel"
          inputMode="tel"
          ayuda="Es el del botón «Escribinos». El que manda los turnos se vincula en la sección WhatsApp."
          value={form.numero}
          onChange={(e) => cambiar('numero', e.target.value)}
          maxLength={30}
        />

        <Seccion titulo="Logo">
          <div className="foto-fila">
            <Logo negocio={{ ...negocio, nombre: form.nombre, logo: form.logo }} className="logo-g" />
            <label className="boton boton-tonal boton-c selector-archivo">
              <Icono n="photo_camera" tam={18} />
              <span>Elegir imagen</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={elegirLogo} />
            </label>
            {(form.logo || (form.logo !== '' && negocio.logoSvg)) && (
              <Boton variante="plano" tam="c" onClick={() => cambiar('logo', '')}>
                Quitar
              </Boton>
            )}
          </div>
        </Seccion>

        <Seccion titulo="Colores del turnero">
          <div className="colores-rapidos">
            {COLORES.map((c) => (
              <button
                key={c}
                type="button"
                className="color-muestra"
                style={{ background: c }}
                aria-label={`Color ${c}`}
                aria-pressed={form.marca.toUpperCase() === c}
                onClick={() => cambiar('marca', c)}
              />
            ))}
            <input type="color" className="color-muestra" aria-label="Otro color" title="Otro color" value={form.marca} onChange={(e) => cambiar('marca', e.target.value)} />
          </div>
          <Segmentado
            etiqueta="Fondo"
            opciones={[
              { valor: 'claro', texto: 'Fondo claro' },
              { valor: 'oscuro', texto: 'Fondo oscuro' }
            ]}
            valor={form.tema}
            alCambiar={(v) => cambiar('tema', v)}
          />
        </Seccion>

        {error && <Aviso tono="error">{error}</Aviso>}
        <Boton type="submit" tam="g" cargando={guardando}>
          Guardar cambios
        </Boton>
      </form>
    </div>
  );
}
