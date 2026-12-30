import { useEffect, useRef, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { datos } from '../datos/index.js';
import { mensajeDeError } from '../datos/errores.js';
import { achicarImagen } from '../imagen.js';
import { claveDeNegocio, guardarModo, useModoNegocio } from '../modo.js';
import { aplicarTema } from '../tema.js';
import { Aviso, Boton, Campo, ElegirImagen, Icono, Logo, Segmentado, Selector, useAvisos } from '../ui/index.jsx';
import Compartir from './Compartir.jsx';
import Senas from './Senas.jsx';
import { Encabezado, Seccion } from './comun.jsx';
import { normalizarTelefono } from '../../../compartido/telefono.js';

const COLORES = ['#C8A24A', '#B3261E', '#D8571F', '#2E7D32', '#00796B', '#1565C0', '#4F5B93', '#7B1FA2', '#AD1457', '#455A64'];
const BASE_RESERVAS = { anticipacionMin: 60, diasVista: 30, intervaloMin: 30, maxActivosPorCliente: 3, cambiosHastaMin: 120 };

const OPCIONES = {
  anticipacionMin: [
    [0, 'Hasta último momento'],
    [30, '30 minutos antes'],
    [60, '1 hora antes'],
    [120, '2 horas antes'],
    [240, '4 horas antes'],
    [720, '12 horas antes'],
    [1440, '1 día antes'],
    [2880, '2 días antes']
  ],
  cambiosHastaMin: [
    [0, 'Hasta el horario del turno'],
    [60, '1 hora antes'],
    [120, '2 horas antes'],
    [240, '4 horas antes'],
    [720, '12 horas antes'],
    [1440, '1 día antes'],
    [2880, '2 días antes']
  ],
  diasVista: [
    [7, '1 semana'],
    [14, '2 semanas'],
    [30, '1 mes'],
    [60, '2 meses'],
    [90, '3 meses']
  ],
  intervaloMin: [
    [15, 'Cada 15 minutos'],
    [30, 'Cada 30 minutos'],
    [45, 'Cada 45 minutos'],
    [60, 'Cada hora'],
    [90, 'Cada hora y media'],
    [120, 'Cada 2 horas']
  ],
  maxActivosPorCliente: [
    [1, '1 turno'],
    [2, '2 turnos'],
    [3, '3 turnos'],
    [5, '5 turnos'],
    [10, '10 turnos']
  ]
};

const PESTANAS = [
  { valor: 'datos', texto: 'Datos' },
  { valor: 'apariencia', texto: 'Apariencia' },
  { valor: 'reservas', texto: 'Reservas' },
  { valor: 'senas', texto: 'Señas' }
];

function Elegir({ campo, valor, alCambiar, ...props }) {
  const opciones = OPCIONES[campo];
  const conocida = opciones.some(([v]) => v === valor);
  return (
    <Selector {...props} value={valor} onChange={(e) => alCambiar(campo, Number(e.target.value))}>
      {!conocida && <option value={valor}>{campo === 'diasVista' ? `${valor} días` : campo === 'maxActivosPorCliente' ? `${valor} turnos` : `${valor} minutos`}</option>}
      {opciones.map(([v, texto]) => (
        <option key={v} value={v}>
          {texto}
        </option>
      ))}
    </Selector>
  );
}

const limpiarInstagram = (valor) =>
  valor
    .trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?].*$/, '');

const formularioDe = (n) => ({
  nombre: n.nombre ?? '',
  descripcion: n.descripcion ?? '',
  direccion: n.direccion ?? '',
  instagram: n.instagram ?? '',
  numero: n.whatsapp?.numero ?? '',
  marca: n.colores.marca,
  tema: n.colores.tema,
  logo: n.logo,
  portada: n.portada ?? '',
  reservas: { ...BASE_RESERVAS, ...n.reservas }
});

export default function Negocio() {
  const { negocio, catalogo } = useOutletContext();
  const avisar = useAvisos();
  const [params, setParams] = useSearchParams();
  const pestana = PESTANAS.some((p) => p.valor === params.get('ver')) ? params.get('ver') : 'datos';
  const [form, setForm] = useState(() => formularioDe(negocio));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [compartir, setCompartir] = useState(false);
  const { elegido } = useModoNegocio();
  const guardados = useRef(null);
  guardados.current = { ...negocio.colores, tema: elegido ?? negocio.colores.tema };

  // Los colores se ven mientras se eligen; al salir sin guardar vuelven los anteriores.
  useEffect(() => aplicarTema({ marca: form.marca, tema: elegido ?? form.tema }), [form.marca, form.tema, elegido]);
  useEffect(() => () => aplicarTema(guardados.current), []);

  const cambiar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const cambiarRegla = (campo, valor) => setForm((f) => ({ ...f, reservas: { ...f.reservas, [campo]: valor } }));

  const elegirImagen = (campo, opciones) => async (archivo) => {
    try {
      cambiar(campo, await achicarImagen(archivo, opciones));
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
    const instagram = limpiarInstagram(form.instagram);
    if (!/^[A-Za-z0-9._]{0,30}$/.test(instagram)) return setError('Revisá el usuario de Instagram');
    setError(null);
    setGuardando(true);
    try {
      const reglas = Object.fromEntries(Object.keys(BASE_RESERVAS).map((k) => [k, form.reservas[k]]));
      await datos.guardarNegocio(negocio.id, {
        nombre,
        descripcion: form.descripcion.trim(),
        direccion: form.direccion.trim(),
        instagram,
        'whatsapp.numero': numero,
        colores: { marca: form.marca, tema: form.tema },
        reservas: reglas,
        ...(form.logo !== negocio.logo ? { logo: form.logo } : {}),
        ...(form.portada !== (negocio.portada ?? '') ? { portada: form.portada } : {})
      });
      setForm((f) => ({ ...f, nombre, numero, instagram }));
      avisar('Guardado', { icono: 'check_circle' });
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="pagina ficha-negocio">
      <Encabezado titulo="Mi negocio" detalle="Cómo te ven y cómo te reservan">
        <Boton variante="tonal" icono="share" onClick={() => setCompartir(true)}>
          Compartir link
        </Boton>
      </Encabezado>

      <Segmentado etiqueta="Qué querés cambiar" opciones={PESTANAS} valor={pestana} alCambiar={(v) => setParams({ ver: v }, { replace: true })} />

      {pestana === 'senas' ? (
        <Senas negocio={negocio} catalogo={catalogo} />
      ) : (
      <form className="formulario" onSubmit={guardar} noValidate>
        {pestana === 'datos' && (
          <>
            <Campo etiqueta="Nombre del negocio" value={form.nombre} onChange={(e) => cambiar('nombre', e.target.value)} maxLength={80} />
            <Campo
              como="textarea"
              rows={3}
              etiqueta="Descripción"
              ayuda="Se muestra debajo del nombre en tu página"
              value={form.descripcion}
              onChange={(e) => cambiar('descripcion', e.target.value)}
              maxLength={400}
            />
            <Campo etiqueta="Dirección del local" icono="location_on" ayuda="Con ciudad, así funciona el botón «Cómo llegar»" value={form.direccion} onChange={(e) => cambiar('direccion', e.target.value)} maxLength={160} />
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
            <Campo etiqueta="Usuario de Instagram" icono="photo_camera" autoCapitalize="none" spellCheck={false} value={form.instagram} onChange={(e) => cambiar('instagram', e.target.value)} maxLength={80} />
          </>
        )}

        {pestana === 'apariencia' && (
          <>
            <Seccion titulo="Portada">
              <div className={`portada-muestra ${form.portada ? '' : 'sin-foto'}`}>{form.portada ? <img src={form.portada} alt="" /> : <Icono n="image" tam={32} />}</div>
              <div className="foto-fila">
                <ElegirImagen icono="add_photo_alternate" alElegir={elegirImagen('portada', { lado: 1400, recortar: true, proporcion: 2.5, maximo: 310000 })}>
                  {form.portada ? 'Cambiar portada' : 'Elegir portada'}
                </ElegirImagen>
                {form.portada && (
                  <Boton variante="plano" tam="c" onClick={() => cambiar('portada', '')}>
                    Quitar
                  </Boton>
                )}
              </div>
              <p className="t-chico apagado">Una foto apaisada del local o de tu trabajo. Se recorta al centro.</p>
            </Seccion>

            <Seccion titulo="Logo">
              <div className="foto-fila">
                <Logo negocio={{ ...negocio, nombre: form.nombre, logo: form.logo }} className="logo-g" />
                <ElegirImagen alElegir={elegirImagen('logo', { lado: 256, maximo: 180000 })}>Elegir imagen</ElegirImagen>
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
                  <button key={c} type="button" className="color-muestra" style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={form.marca.toUpperCase() === c} onClick={() => cambiar('marca', c)} />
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
                alCambiar={(v) => {
                  guardarModo(claveDeNegocio(negocio.id), null);
                  cambiar('tema', v);
                }}
              />
            </Seccion>
          </>
        )}

        {pestana === 'reservas' && (
          <>
            <Elegir campo="anticipacionMin" etiqueta="Se puede reservar hasta" ayuda="Para que nadie te saque un turno sobre la hora" valor={form.reservas.anticipacionMin} alCambiar={cambiarRegla} />
            <Elegir campo="cambiosHastaMin" etiqueta="Se puede cambiar o cancelar hasta" ayuda="Después de ese momento tienen que escribirte" valor={form.reservas.cambiosHastaMin} alCambiar={cambiarRegla} />
            <Elegir campo="diasVista" etiqueta="Agenda abierta por" ayuda="Hasta cuándo se ven días libres" valor={form.reservas.diasVista} alCambiar={cambiarRegla} />
            <Elegir campo="intervaloMin" etiqueta="Horarios que se ofrecen" valor={form.reservas.intervaloMin} alCambiar={cambiarRegla} />
            <Elegir campo="maxActivosPorCliente" etiqueta="Turnos pendientes por persona" ayuda="Cuántos puede tener reservados a la vez el mismo número" valor={form.reservas.maxActivosPorCliente} alCambiar={cambiarRegla} />
          </>
        )}

        {error && <Aviso tono="error">{error}</Aviso>}
        <Boton type="submit" tam="g" cargando={guardando}>
          Guardar cambios
        </Boton>
      </form>
      )}
      <Compartir abierta={compartir} negocio={negocio} alCerrar={() => setCompartir(false)} />
    </div>
  );
}
