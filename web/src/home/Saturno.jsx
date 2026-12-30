import { useEffect, useRef, useState } from 'react';
import Icono from '../ui/Icono.jsx';
import { useLente } from '../ui/lente.js';
import { crearPlaneta, horaDe } from './planeta.js';

const imagenes = import.meta.glob('./objetos/*.webp', { eager: true, import: 'default' });
const imagen = (nombre) => imagenes[`./objetos/${nombre}.webp`];

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const RESERVAS = [
  { quien: 'Lucía', dia: 3, que: 'corte con Vera', claro: '11:02', oscuro: '02:14' },
  { quien: 'Tomás', dia: 4, que: 'barba con Bruno', claro: '12:40', oscuro: '23:47' },
  { quien: 'Renata', dia: 1, que: 'color con Abril', claro: '15:18', oscuro: '01:30' },
  { quien: 'Iván', dia: 0, que: 'corte con Bruno', claro: '17:05', oscuro: '04:52' }
];
const SEMANA = [
  { dia: 0, desde: 4, largo: 1.5, color: '#a9c7ff' },
  { dia: 1, desde: 1, largo: 2, color: '#ffc2a6' },
  { dia: 1, desde: 7.5, largo: 1.5, color: '#cdbfff' },
  { dia: 2, desde: 5, largo: 2, color: '#a9c7ff' },
  { dia: 3, desde: 1.5, largo: 1.5, color: '#cdbfff' },
  { dia: 4, desde: 0.5, largo: 1.5, color: '#a9c7ff' },
  { dia: 4, desde: 6, largo: 2, color: '#ffc2a6' },
  { dia: 5, desde: 2.5, largo: 2.5, color: '#cdbfff' }
];
const OBJETOS = [
  { id: 'crono', prof: 1, x: 0.2, y: 1.66, xm: -1.7, ym: 1.12, ancho: 0.58, sube: 6, gira: 3, dura: 3.9, llega: 0.5 },
  { id: 'campana', prof: 1.5, x: 2.1, y: 0.42, xm: 1.72, ym: 0.98, ancho: 0.62, sube: 7, gira: 4, dura: 4.4, llega: 0.62 },
  { id: 'mensaje', prof: 1.3, x: -2.02, y: 0.34, xm: -1.72, ym: -1.36, ancho: 0.6, sube: 8, gira: 3, dura: 4.9, llega: 0.7 },
  { id: 'reloj', prof: 1.7, x: -2.16, y: -0.66, soloCompu: true, ancho: 0.62, sube: 6, gira: 3, dura: 4.2, llega: 0.78 },
  { id: 'tijera', prof: 1.9, x: 0.4, y: -1.56, xm: 0.1, ym: -1.72, ancho: 0.6, sube: 7, gira: 4, dura: 4.6, llega: 0.86 },
  { id: 'moneda', prof: 1.2, x: 2.24, y: -0.42, soloCompu: true, ancho: 0.4, sube: 5, gira: 5, dura: 3.6, llega: 0.94 },
  { id: 'celular', prof: 2.3, x: 1.62, y: -1.2, xm: 1.55, ym: -1.2, ancho: 1.02, sube: 8, gira: 1.6, dura: 5.2, llega: 0.42, alto: 597, base: 380 }
];
const CHISPAS = [
  { x: -0.74, y: 1.86, tam: 22, color: '#fff', dura: 3.1 },
  { x: 2.36, y: 1.16, tam: 20, color: '#d9ccff', dura: 2.6 },
  { x: -1.72, y: -0.12, tam: 13, color: '#fff', dura: 2.2 },
  { x: 0.92, y: -1.86, tam: 15, color: '#ffe1cf', dura: 2.8 },
  { x: 2.26, y: -1.72, tam: 19, color: '#ffe9d9', dura: 3.4 },
  { x: -2.36, y: -1.2, tam: 12, color: '#c9d9ff', dura: 2.4 }
];

function Flotante({ id, prof, x, y, xm = x, ym = y, sube, gira, dura, llega, soloCompu, angosta, children }) {
  return (
    <div className={`flotante ${soloCompu ? 'solo-compu' : ''} ${angosta ? 'angosta' : ''}`} data-prof={prof} data-objeto={id} style={{ '--x': x, '--y': y, '--xm': xm, '--ym': ym }}>
      <div className="flotante-vaiven" style={{ '--sube': sube, '--gira': gira, '--dura': `${dura}s`, '--llega': `${llega}s` }}>
        {children}
      </div>
    </div>
  );
}

function Pieza({ id, ancho, base = 280, alto = 280 }) {
  return (
    <div className="pieza-3d" style={{ '--ancho': ancho }}>
      <img className="de-dia" src={imagen(`${id}-dia`)} alt="" width={base} height={alto} />
      <img className="de-noche" src={imagen(`${id}-noche`)} alt="" width={base} height={alto} />
    </div>
  );
}

const sePisan = (a, b) => a.dia === b.dia && a.desde < b.desde + b.largo && b.desde < a.desde + a.largo;

export default function Saturno({ modo, children }) {
  const hero = useRef(null);
  const lienzo = useRef(null);
  const carta = useRef(null);
  const foto = useRef(null);
  const aviso = useRef(null);
  const planeta = useRef(null);
  const [turno, setTurno] = useState({ n: 0, hora: '16:30', visible: true, sumados: [] });
  const noche = modo === 'oscuro';

  useEffect(() => {
    const campana = hero.current.querySelector('[data-objeto=campana] .pieza-3d');
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
    planeta.current = crearPlaneta({
      hero: hero.current,
      lienzo: lienzo.current,
      carta: carta.current,
      foto: foto.current,
      noche,
      alOcultar: () => setTurno((t) => ({ ...t, visible: false })),
      alReservar: (k) => {
        if (!quieto.matches) campana.animate([0, 16, -13, 9, -6, 3, 0].map((a) => ({ transform: `rotate(${a}deg)` })), { duration: 1100, easing: 'ease-in-out' });
        setTurno((t) => {
          const n = (t.n + 1) % RESERVAS.length;
          const nuevo = { dia: RESERVAS[n].dia, desde: Math.min(10, Math.max(0, (k * 30 - 60) / 60)), largo: 1, nuevo: true };
          return { n, hora: horaDe(k), visible: true, sumados: [...t.sumados, nuevo].slice(-3) };
        });
      }
    });
    return () => planeta.current?.cerrar();
  }, []);

  useEffect(() => planeta.current?.anochecer(noche), [noche]);
  useLente(aviso, { canto: 20, fuerza: 64, desenfoque: 7, color: 'saturate(1.7) brightness(1.04)' });

  const reserva = RESERVAS[turno.n];
  const bloques = [...SEMANA.filter((s) => !turno.sumados.some((n) => sePisan(s, n))), ...turno.sumados];

  return (
    <section className="hero" ref={hero}>
      <div className="hero-carta cielo" ref={carta} />
      <img className="hero-foto de-dia" ref={foto} src={imagen('saturno-dia')} alt="" width="1400" height="900" />
      <img className="hero-foto de-noche" src={imagen('saturno-noche')} alt="" width="1400" height="900" />
      <canvas className="hero-lienzo" ref={lienzo} role="img" aria-label="Saturno con sus anillos hechos de horarios: los reservados se encienden" />
      <div className="flota" aria-hidden="true">
        {CHISPAS.map((c) => (
          <svg key={`${c.x}${c.y}`} className="chispa" viewBox="-10 -10 20 20" style={{ '--x': c.x, '--y': c.y, '--tam': `${c.tam}px`, '--dura': `${c.dura}s`, color: c.color }}>
            <path d="M0-10C.9-2.4 2.4-.9 10 0 2.4.9.9 2.4 0 10-.9 2.4-2.4.9-10 0-2.4-.9-.9-2.4 0-10Z" fill="currentColor" />
          </svg>
        ))}
        {OBJETOS.map((o) => (
          <Flotante key={o.id} {...o}>
            <Pieza {...o} />
          </Flotante>
        ))}
        <Flotante prof={2} x={1.36} y={1.5} sube={6} gira={0.8} dura={5.1} llega={0.3} soloCompu>
          <div className="lamina lamina-semana vidrio">
            <p>Esta semana</p>
            <ol>
              {DIAS.map((nombre, dia) => (
                <li key={nombre}>
                  {nombre[0]}
                  <i>
                    {bloques
                      .filter((b) => b.dia === dia)
                      .map((b) => (
                        <u key={`${b.desde}${b.nuevo ?? ''}`} data-nuevo={b.nuevo} style={{ top: `${(b.desde / 11) * 100}%`, height: `${(b.largo / 11) * 100}%`, '--color': b.color }} />
                      ))}
                  </i>
                </li>
              ))}
            </ol>
          </div>
        </Flotante>
        <Flotante prof={1.8} x={-1.22} y={-1.5} sube={7} gira={0.8} dura={4.7} llega={0.36} soloCompu angosta>
          <div className="lamina lamina-hoy vidrio">
            <p>
              Hoy <span>10 turnos</span>
            </p>
            <ul>
              <li>
                <b className="numeros">15:00</b>Balayage, Carla
              </li>
              <li>
                <b className="numeros">17:00</b>Corte, Nico
              </li>
            </ul>
          </div>
        </Flotante>
        <Flotante prof={2.6} x={-1.2} y={1.12} xm={-0.1} ym={1.72} sube={5} gira={0.5} dura={4.3} llega={0.2}>
          <div>
            <div className="lamina lamina-aviso vidrio" ref={aviso} data-visible={turno.visible || undefined}>
              <span className="lamina-cara">{reserva.quien[0]}</span>
              <div>
                <p>
                  <b>{reserva.quien} reservó</b>
                  <span className="numeros">{reserva[modo]}</span>
                </p>
                <p>
                  {DIAS[reserva.dia]} {turno.hora}, {reserva.que}
                </p>
                <p className="lamina-ok">
                  <Icono n="check_circle" lleno tam={17} />
                  Confirmado
                </p>
              </div>
            </div>
          </div>
        </Flotante>
      </div>
      {children}
    </section>
  );
}
