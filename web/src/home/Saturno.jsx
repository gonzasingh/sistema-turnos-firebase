import { useEffect, useRef } from 'react';
import Icono from '../ui/Icono.jsx';

const VUELTA = Math.PI * 2;
const GIRO = -0.35;
const APLASTE = 0.31;
const APERTURA = 9 * 60;
// Cada anillo es un día de 9 a 20 h partido en turnos de 15 minutos.
const ANILLOS = [
  { radio: 1.42, ancho: 0.17, velocidad: 0.021 },
  { radio: 1.7, ancho: 0.22, velocidad: 0.016 },
  { radio: 2.02, ancho: 0.2, velocidad: 0.012 }
];
const TURNOS = 44;

const horaDe = (i) => {
  const m = APERTURA + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const canales = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mezclar = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const rgb = (color) => `rgb(${color.map(Math.round).join(',')})`;

const BANDAS = ['#6b4519', '#8a5d28', '#b07c3b', '#8f632d', '#d19f58', '#b98340', '#e6bb78', '#f3d39b', '#cf9a50', '#e2b36c', '#c48c45', '#f0cb8f', '#fae0b1', '#e3b168', '#f2cc8d', '#cb9549', '#dca960', '#a8733a', '#bf8a45', '#8d602c'].map(canales);
const FONDO = canales('#111318');
const LIBRE = canales('#363a43');
const ENCIMA = canales('#8c919a');
const RESERVADO = canales('#ffb953');
const RECIEN = canales('#ffe2b0');

function dibujarPlaneta(r, dpr) {
  const lado = Math.ceil(r * 2 + 4);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = lado * dpr;
  const c = lienzo.getContext('2d');
  c.scale(dpr, dpr);
  c.translate(lado / 2, lado / 2);
  c.beginPath();
  c.arc(0, 0, r, 0, VUELTA);
  c.clip();
  c.rotate(GIRO);
  const b = Math.asin(APLASTE);
  for (let lat = b - Math.PI / 2; lat <= Math.PI / 2; lat += 0.016) {
    const pos = ((lat + Math.PI / 2) / Math.PI) * (BANDAS.length - 1);
    const i = Math.min(BANDAS.length - 2, Math.floor(pos));
    const t = pos - i;
    c.fillStyle = rgb(mezclar(BANDAS[i], BANDAS[i + 1], t * t * (3 - 2 * t)));
    c.beginPath();
    c.ellipse(0, -Math.sin(lat) * Math.cos(b) * r, Math.cos(lat) * r, Math.cos(lat) * r * APLASTE, 0, 0, VUELTA);
    c.fill();
  }
  // La sombra de los anillos y después la noche.
  c.strokeStyle = 'rgba(46, 25, 2, 0.26)';
  ANILLOS.forEach((a) => {
    c.lineWidth = a.ancho * r * 0.3;
    c.beginPath();
    c.ellipse(0, -r * 0.2, a.radio * r * 0.9, a.radio * r * APLASTE * 0.62, 0, 0, Math.PI);
    c.stroke();
  });
  c.rotate(-GIRO);
  const noche = c.createRadialGradient(-r * 0.46, -r * 0.5, r * 0.3, -r * 0.3, -r * 0.32, r * 1.52);
  noche.addColorStop(0, 'rgba(255, 244, 220, 0.16)');
  noche.addColorStop(0.36, 'rgba(30, 18, 4, 0)');
  noche.addColorStop(0.74, 'rgba(22, 15, 12, 0.6)');
  noche.addColorStop(1, 'rgba(13, 14, 19, 0.96)');
  c.fillStyle = noche;
  c.fillRect(-r, -r, r * 2, r * 2);
  return { lienzo, lado };
}

export default function Saturno() {
  const lienzo = useRef(null);
  const etiqueta = useRef(null);
  const hora = useRef(null);

  useEffect(() => {
    const el = lienzo.current;
    const c = el.getContext('2d');
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
    let semilla = 20;
    const azar = () => {
      semilla = (semilla * 16807) % 2147483647;
      return semilla / 2147483647;
    };
    const turnos = ANILLOS.flatMap((a, anillo) =>
      Array.from({ length: TURNOS }, (_, i) => {
        const reservado = azar() < 0.34;
        return { anillo, i, reservado, tinte: reservado ? 1 : 0, realce: 0, x: 0, y: 0, frente: false };
      })
    );
    let ancho = 0;
    let alto = 0;
    let radio = 0;
    let cx = 0;
    let cy = 0;
    let planeta = null;
    let cuadro = 0;
    let antes = 0;
    let tiempo = 0;
    let entrada = quieto.matches ? 1 : 0;
    let proximo = 1.6;
    let visible = true;
    let actual = null;
    let resto = 0;
    let puntero = null;
    let inclinar = 0;
    let destino = 0;

    const medir = () => {
      const caja = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ancho = caja.width;
      alto = caja.height;
      el.width = Math.round(ancho * dpr);
      el.height = Math.round(alto * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      radio = Math.min(ancho * 0.232, alto * 0.33);
      cx = ancho / 2;
      cy = alto / 2;
      planeta = dibujarPlaneta(radio, dpr);
      pintar(0);
    };

    const mostrar = (t, segundos) => {
      actual = t;
      resto = segundos;
      hora.current.textContent = horaDe(t.i);
      etiqueta.current.dataset.visible = 'si';
    };

    const reservar = (t, segundos = 2.1) => {
      t.reservado = true;
      t.realce = 1;
      mostrar(t, segundos);
      const tomados = turnos.filter((x) => x.reservado);
      if (tomados.length > turnos.length * 0.62) tomados.filter((x) => x !== t && !x.frente).slice(0, 3).forEach((x) => (x.reservado = false));
    };

    const trazar = (t, giro, k) => {
      const a = ANILLOS[t.anillo];
      const medio = (VUELTA / TURNOS) * 0.39;
      const angulo = ((t.i / TURNOS) * VUELTA + tiempo * a.velocidad * VUELTA + t.anillo * 0.07) % VUELTA;
      const s = Math.sin(angulo);
      const co = Math.cos(angulo);
      const px = co * a.radio * radio;
      const py = s * a.radio * radio * k;
      t.x = cx + px * Math.cos(giro) - py * Math.sin(giro);
      t.y = cy + px * Math.sin(giro) + py * Math.cos(giro);
      t.frente = s > 0;
      return { medio, angulo, s, centro: a.radio * radio, mitad: a.ancho * radio * (0.5 + t.realce * 0.22) };
    };

    const pintar = (dt) => {
      const giro = GIRO + inclinar * 0.07;
      const k = APLASTE + inclinar * 0.02;
      c.clearRect(0, 0, ancho, alto);
      const suave = 1 - (1 - entrada) ** 3;
      const formas = turnos.map((t) => {
        t.tinte += ((t.reservado ? 1 : 0) - t.tinte) * (dt ? Math.min(1, dt * 7) : quieto.matches ? 1 : 0);
        t.realce = Math.max(0, t.realce - dt * 1.4);
        return [t, trazar(t, giro, k)];
      });
      const capa = (frente) => {
        c.save();
        c.translate(cx, cy);
        c.rotate(giro);
        c.lineJoin = 'round';
        c.lineWidth = radio * 0.016;
        for (const [t, f] of formas) {
          if (f.s > 0 !== frente) continue;
          const llega = Math.min(1, Math.max(0, suave * 1.6 - (((t.i + t.anillo * 6) % TURNOS) / TURNOS) * 0.6));
          if (!llega) continue;
          const medio = f.medio * llega;
          const dentro = f.centro - f.mitad * llega;
          const fuera = f.centro + f.mitad * llega;
          const luz = frente ? 1 : f.angulo > 5.3 && f.angulo < 6.02 ? 0.24 : 0.6;
          const encima = puntero?.turno === t && !t.reservado;
          const color = encima ? ENCIMA : mezclar(LIBRE, t.realce > 0 ? RECIEN : RESERVADO, t.tinte);
          c.fillStyle = c.strokeStyle = rgb(mezclar(FONDO, color, luz));
          c.beginPath();
          c.ellipse(0, 0, fuera, fuera * k, 0, f.angulo - medio, f.angulo + medio);
          c.ellipse(0, 0, dentro, dentro * k, 0, f.angulo + medio, f.angulo - medio, true);
          c.closePath();
          c.fill();
          c.stroke();
        }
        c.restore();
      };
      capa(false);
      const escala = 0.86 + 0.14 * suave;
      const lado = planeta.lado * escala;
      c.globalAlpha = Math.min(1, suave * 1.5);
      c.drawImage(planeta.lienzo, cx - lado / 2, cy - lado / 2, lado, lado);
      c.globalAlpha = 1;
      capa(true);
      if (actual) etiqueta.current.style.transform = `translate(${actual.x.toFixed(1)}px, ${actual.y.toFixed(1)}px)`;
    };

    const paso = (ahora) => {
      cuadro = 0;
      const dt = Math.min(0.05, (ahora - antes) / 1000 || 0);
      antes = ahora;
      entrada = Math.min(1, entrada + dt / 1.5);
      if (!quieto.matches) tiempo += dt;
      inclinar += (destino - inclinar) * Math.min(1, dt * 4);
      if (resto > 0) {
        resto -= dt;
        if (resto <= 0) delete etiqueta.current.dataset.visible;
      }
      if (!quieto.matches && entrada === 1 && !puntero) {
        proximo -= dt;
        if (proximo <= 0) {
          proximo = 3.1;
          const libres = turnos.filter((t) => !t.reservado && t.frente && t.x > ancho * 0.12 && t.x < ancho * 0.82);
          if (libres.length) reservar(libres[Math.floor(Math.random() * libres.length)]);
        }
      }
      pintar(dt);
      seguir();
    };
    const seguir = () => {
      if (!cuadro && visible && !document.hidden) cuadro = requestAnimationFrame(paso);
    };
    const cortar = () => {
      cancelAnimationFrame(cuadro);
      cuadro = 0;
      antes = performance.now();
    };

    const buscar = (e) => {
      const caja = el.getBoundingClientRect();
      const x = e.clientX - caja.left;
      const y = e.clientY - caja.top;
      let mejor = null;
      let distancia = 22;
      for (const t of turnos) {
        if (!t.frente && Math.hypot(t.x - cx, t.y - cy) < radio) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < distancia) [mejor, distancia] = [t, d];
      }
      return mejor;
    };
    const mover = (e) => {
      if (e.pointerType === 'touch') return;
      const turno = buscar(e);
      puntero = { turno };
      el.style.cursor = turno && !turno.reservado ? 'pointer' : '';
      if (!quieto.matches) destino = ((e.clientX - el.getBoundingClientRect().left) / ancho - 0.5) * 2;
    };
    const salir = () => {
      puntero = null;
      destino = 0;
      el.style.cursor = '';
    };
    const tocar = (e) => {
      const turno = buscar(e);
      if (turno && !turno.reservado) reservar(turno, 2.6);
    };

    const tamanio = new ResizeObserver(medir);
    tamanio.observe(el);
    const vista = new IntersectionObserver(([x]) => {
      visible = x.isIntersecting;
      if (visible) seguir();
      else cortar();
    });
    vista.observe(el);
    const pestania = () => (document.hidden ? cortar() : seguir());
    document.addEventListener('visibilitychange', pestania);
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerleave', salir);
    el.addEventListener('click', tocar);
    medir();
    seguir();
    return () => {
      cortar();
      tamanio.disconnect();
      vista.disconnect();
      document.removeEventListener('visibilitychange', pestania);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerleave', salir);
      el.removeEventListener('click', tocar);
    };
  }, []);

  return (
    <div className="saturno">
      <canvas ref={lienzo} role="img" aria-label="Saturno con sus anillos hechos de horarios: los reservados se encienden" />
      <span ref={etiqueta} className="saturno-turno" aria-hidden="true">
        <span>
          <Icono n="check" tam={18} />
          <b ref={hora} className="numeros" />
        </span>
      </span>
    </div>
  );
}
