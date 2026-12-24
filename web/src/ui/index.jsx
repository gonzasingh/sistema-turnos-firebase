import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icono from './Icono.jsx';

export { Icono };

export function Girador({ tam = 40, className = '' }) {
  return (
    <svg className={`girador ${className}`} width={tam} height={tam} viewBox="0 0 48 48" role="progressbar" aria-label="Cargando">
      <path
        className="girador-forma"
        d="M24 4.5c2.6 0 4.2 2.4 6.4 3.3 2.3.9 5.1.2 6.9 2 1.8 1.8 1.1 4.6 2 6.9.9 2.2 3.3 3.8 3.3 6.4s-2.4 4.2-3.3 6.4c-.9 2.3-.2 5.1-2 6.9-1.8 1.8-4.6 1.1-6.9 2-2.2.9-3.8 3.3-6.4 3.3s-4.2-2.4-6.4-3.3c-2.3-.9-5.1-.2-6.9-2-1.8-1.8-1.1-4.6-2-6.9-.9-2.2-3.3-3.8-3.3-6.4s2.4-4.2 3.3-6.4c.9-2.3.2-5.1 2-6.9 1.8-1.8 4.6-1.1 6.9-2 2.2-.9 3.8-3.3 6.4-3.3z"
      />
    </svg>
  );
}

export function Boton({ variante = 'lleno', tam, icono, iconoFin, cargando = false, como: Como = 'button', className = '', children, ...props }) {
  const extra = Como === 'button' ? { type: props.type ?? 'button', disabled: props.disabled || cargando } : {};
  return (
    <Como className={`boton boton-${variante} ${tam ? `boton-${tam}` : ''} ${className}`} aria-busy={cargando || undefined} {...props} {...extra}>
      {cargando ? <Girador tam={20} className="girador-boton" /> : icono ? <Icono n={icono} tam={tam === 'g' ? 24 : 20} /> : null}
      {children != null && <span className="boton-texto">{children}</span>}
      {iconoFin && !cargando && <Icono n={iconoFin} tam={20} />}
    </Como>
  );
}

export function BotonIcono({ icono, etiqueta, variante = 'estandar', lleno = false, className = '', ...props }) {
  return (
    <button type="button" className={`boton-icono boton-icono-${variante} ${className}`} aria-label={etiqueta} title={etiqueta} {...props}>
      <Icono n={icono} lleno={lleno} tam={24} />
    </button>
  );
}

export function Chip({ seleccionado = false, icono, children, className = '', ...props }) {
  return (
    <button type="button" className={`chip ${className}`} aria-pressed={seleccionado} {...props}>
      {seleccionado ? <Icono n="check" tam={18} className="chip-check" /> : icono ? <Icono n={icono} tam={18} /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Campo({ etiqueta, ayuda, error, icono, como: Como = 'input', className = '', ...props }) {
  const id = useId();
  return (
    <div className={`campo ${error ? 'con-error' : ''} ${icono ? 'con-icono' : ''} ${className}`}>
      <div className="campo-caja">
        {icono && <Icono n={icono} tam={20} className="campo-icono" />}
        <Como id={id} placeholder=" " aria-invalid={Boolean(error)} aria-describedby={ayuda || error ? `${id}-a` : undefined} {...props} />
        <label htmlFor={id}>{etiqueta}</label>
      </div>
      {(error || ayuda) && (
        <p id={`${id}-a`} className="campo-ayuda" role={error ? 'alert' : undefined}>
          {error || ayuda}
        </p>
      )}
    </div>
  );
}

export function Selector({ etiqueta, ayuda, children, className = '', ...props }) {
  const id = useId();
  return (
    <div className={`campo campo-selector ${className}`}>
      <div className="campo-caja">
        <select id={id} {...props}>
          {children}
        </select>
        <label htmlFor={id}>{etiqueta}</label>
        <Icono n="keyboard_arrow_down" tam={22} className="campo-flecha" />
      </div>
      {ayuda && <p className="campo-ayuda">{ayuda}</p>}
    </div>
  );
}

export function Interruptor({ marcado, alCambiar, children, detalle, disabled }) {
  return (
    <label className={`interruptor ${disabled ? 'deshabilitado' : ''}`}>
      <span className="interruptor-texto">
        <span>{children}</span>
        {detalle && <span className="t-chico apagado">{detalle}</span>}
      </span>
      <input type="checkbox" role="switch" checked={marcado} disabled={disabled} onChange={(e) => alCambiar(e.target.checked)} />
      <span className="interruptor-pista" aria-hidden="true">
        <span className="interruptor-perilla" />
      </span>
    </label>
  );
}

export function BotonModo({ modo, alCambiar, className = '' }) {
  return (
    <button type="button" className={`modo ${className}`} role="switch" aria-checked={modo === 'oscuro'} aria-label="Modo oscuro" onClick={alCambiar}>
      <span className="modo-gota" />
      <Icono n="sol" lleno tam={18} className="modo-sol" />
      <Icono n="luna" lleno tam={18} className="modo-luna" />
    </button>
  );
}

const TONOS = ['primary', 'secondary'];

// El logo que subió el negocio (imagen) o el de ejemplo (SVG del repo). Sin ninguno, la inicial.
export function Logo({ negocio, className = '' }) {
  const imagen = negocio?.logo?.startsWith('data:image/') ? negocio.logo : null;
  if (imagen) {
    return (
      <span className={`logo ${className}`}>
        <img src={imagen} alt="" />
      </span>
    );
  }
  if (negocio?.logoSvg && negocio.logo !== '') {
    return <span className={`logo ${className}`} dangerouslySetInnerHTML={{ __html: negocio.logoSvg }} />;
  }
  return (
    <span className={`logo logo-letra ${className}`} aria-hidden="true">
      {negocio?.nombre?.trim()[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

export function Avatar({ nombre = '', tam = 40, tono, foto }) {
  const iniciales = nombre
    .replace(/^(Dra?\.|Lic\.)\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const t = tono ?? TONOS[h % TONOS.length];
  if (foto?.startsWith('data:image/')) {
    return <img className="avatar avatar-foto" src={foto} alt="" width={tam} height={tam} style={{ width: tam, height: tam }} />;
  }
  return (
    <span className={`avatar avatar-${t}`} style={{ width: tam, height: tam, fontSize: tam * 0.4 }} aria-hidden="true">
      {iniciales || '?'}
    </span>
  );
}

export function Miniatura({ foto, icono, tam = 56 }) {
  if (foto?.startsWith('data:image/')) return <img className="miniatura" src={foto} alt="" width={tam} height={tam} style={{ width: tam, height: tam }} />;
  return (
    <span className="miniatura miniatura-vacia" style={{ width: tam, height: tam }} aria-hidden="true">
      <Icono n={icono} tam={Math.round(tam * 0.42)} />
    </span>
  );
}

export function ElegirImagen({ children, icono = 'photo_camera', alElegir }) {
  return (
    <label className="boton boton-tonal boton-c selector-archivo">
      <Icono n={icono} tam={18} />
      <span>{children}</span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = '';
          if (archivo) alElegir(archivo);
        }}
      />
    </label>
  );
}

export function Vacio({ icono = 'event_available', titulo, children, accion }) {
  return (
    <div className="vacio">
      <span className="vacio-icono">
        <Icono n={icono} tam={32} />
      </span>
      <p className="t-titulo">{titulo}</p>
      {children && <p className="t-cuerpo apagado">{children}</p>}
      {accion}
    </div>
  );
}

export function Aviso({ tono = 'info', icono, children, accion }) {
  const iconos = { info: 'info', error: 'error', ok: 'check_circle', alerta: 'warning' };
  return (
    <div className={`aviso aviso-${tono}`} role={tono === 'error' ? 'alert' : 'status'}>
      <Icono n={icono ?? iconos[tono]} tam={20} lleno={tono === 'ok'} />
      <div className="aviso-texto">{children}</div>
      {accion}
    </div>
  );
}

export function Hoja({ abierta, alCerrar, titulo, subtitulo, children, acciones, ancho = 'm' }) {
  const ref = useRef(null);
  const cuerpo = useRef(null);
  const arrastre = useRef(null);
  const [montada, setMontada] = useState(abierta);

  useEffect(() => {
    if (abierta) setMontada(true);
  }, [abierta]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) {
      d.showModal();
      requestAnimationFrame(() => requestAnimationFrame(() => (d.dataset.estado = 'abierta')));
    }
    if (!abierta && d.open) {
      d.dataset.estado = 'cerrando';
      const t = setTimeout(() => {
        d.close();
        setMontada(false);
      }, 240);
      return () => clearTimeout(t);
    }
  }, [abierta, montada]);

  const empezar = (e) => {
    if (e.pointerType === 'mouse' || arrastre.current) return;
    arrastre.current = { y: e.clientY, t: performance.now(), dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    cuerpo.current.style.transition = 'none';
  };
  const mover = (e) => {
    const a = arrastre.current;
    if (!a) return;
    const dy = e.clientY - a.y;
    a.dy = dy;
    cuerpo.current.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`;
  };
  const soltar = () => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a) return;
    cuerpo.current.style.transition = '';
    cuerpo.current.style.transform = '';
    const velocidad = a.dy / (performance.now() - a.t);
    if (a.dy > 110 || velocidad > 0.5) alCerrar();
  };

  if (!montada) return null;
  return createPortal(
    <dialog
      ref={ref}
      className={`hoja hoja-${ancho}`}
      aria-label={titulo}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
    >
      <div className="hoja-cuerpo" ref={cuerpo}>
        <div className="hoja-tirador" onPointerDown={empezar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          <span className="hoja-agarre" aria-hidden="true" />
          <header className="hoja-cabecera">
            <div>
              <h2 className="t-titulo-g">{titulo}</h2>
              {subtitulo && <p className="t-chico apagado">{subtitulo}</p>}
            </div>
            <BotonIcono icono="close" etiqueta="Cerrar" onClick={alCerrar} />
          </header>
        </div>
        <div className="hoja-contenido">{children}</div>
        {acciones && <footer className="hoja-acciones">{acciones}</footer>}
      </div>
    </dialog>,
    document.body
  );
}

const ContextoAvisos = createContext(() => {});

export function ProveedorAvisos({ children }) {
  const [lista, setLista] = useState([]);
  const avisar = useCallback((texto, opciones = {}) => {
    const id = Math.random().toString(36).slice(2);
    setLista((l) => [...l.slice(-2), { id, texto, ...opciones }]);
    setTimeout(() => setLista((l) => l.map((x) => (x.id === id ? { ...x, saliendo: true } : x))), opciones.duracion ?? 4200);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), (opciones.duracion ?? 4200) + 250);
  }, []);
  return (
    <ContextoAvisos.Provider value={avisar}>
      {children}
      {createPortal(
        <div className="avisos" aria-live="polite">
          {lista.map((x) => (
            <div key={x.id} className={`snack ${x.saliendo ? 'saliendo' : ''} ${x.tono === 'error' ? 'snack-error' : ''}`}>
              {x.icono && <Icono n={x.icono} tam={20} />}
              <span>{x.texto}</span>
              {x.accion && (
                <button type="button" className="snack-accion" onClick={x.accion.hacer}>
                  {x.accion.texto}
                </button>
              )}
            </div>
          ))}
        </div>,
        document.body
      )}
    </ContextoAvisos.Provider>
  );
}

export function useAvisos() {
  return useContext(ContextoAvisos);
}

export function Segmentado({ opciones, valor, alCambiar, etiqueta }) {
  const caja = useRef(null);
  useLayoutEffect(() => {
    const el = caja.current;
    const medir = () => {
      const elegida = el.querySelector('[aria-checked=true]');
      if (!elegida) return;
      el.style.setProperty('--x', `${elegida.offsetLeft}px`);
      el.style.setProperty('--ancho', `${elegida.offsetWidth}px`);
    };
    medir();
    const tamanio = new ResizeObserver(medir);
    tamanio.observe(el);
    return () => tamanio.disconnect();
  }, [valor, opciones]);
  return (
    <div className="segmentado" role="radiogroup" aria-label={etiqueta} ref={caja}>
      {opciones.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} className="segmentado-opcion" onClick={() => alCambiar(o.valor)}>
          {o.icono && <Icono n={o.icono} tam={18} />}
          <span>{o.texto}</span>
        </button>
      ))}
    </div>
  );
}

export function aFecha(x) {
  if (!x) return null;
  if (x instanceof Date) return x;
  if (typeof x.toDate === 'function') return x.toDate();
  if (typeof x.seconds === 'number') return new Date(x.seconds * 1000);
  return new Date(x);
}

const formatoHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const formatoDia = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });

export function haceCuanto(x) {
  const f = aFecha(x);
  if (!f) return '';
  const seg = (Date.now() - f.getTime()) / 1000;
  if (seg < 0) {
    const min = Math.round(-seg / 60);
    if (min < 60) return `en ${min} min`;
    if (min < 1440) return `en ${Math.round(min / 60)} h`;
    return `${formatoDia.format(f)} ${formatoHora.format(f)}`;
  }
  if (seg < 60) return 'recién';
  if (seg < 3600) return `hace ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `hace ${Math.floor(seg / 3600)} h`;
  return `${formatoDia.format(f)} ${formatoHora.format(f)}`;
}
