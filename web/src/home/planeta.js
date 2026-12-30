import fragmento from './saturno.frag?raw';

const VERTICE = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0., 1.); }`;
const UNIFORMES = ['uRes', 'uCard', 'uCorner', 'uVer', 'uC', 'uR', 'uT', 'uN', 'uU', 'uV', 'uW', 'uS', 'uLuna', 'uFoco', 'uHoras'];
const VUELTA = Math.PI * 2;
const PIEZAS = 28;
const APERTURA = 8 * 60;
const CAMARA = 9;
const RADIO = 1.72;
const ORBITA = 2.36;

const acercar = (a, b, k) => a + (b - a) * k;
export const horaDe = (k) => `${String(Math.floor((APERTURA + k * 30) / 60)).padStart(2, '0')}:${k % 2 ? '30' : '00'}`;

function programa(g) {
  const pieza = (tipo, texto) => {
    const s = g.createShader(tipo);
    g.shaderSource(s, texto);
    g.compileShader(s);
    return s;
  };
  const p = g.createProgram();
  g.attachShader(p, pieza(g.VERTEX_SHADER, VERTICE));
  g.attachShader(p, pieza(g.FRAGMENT_SHADER, fragmento));
  g.linkProgram(p);
  return g.getProgramParameter(p, g.LINK_STATUS) ? p : null;
}

function dibujarHoras() {
  const lienzo = document.createElement('canvas');
  lienzo.width = 1024;
  lienzo.height = 896;
  const c = lienzo.getContext('2d');
  c.fillRect(0, 0, 1024, 896);
  c.fillStyle = '#fff';
  c.font = '700 84px Inter, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '-3px';
  for (let k = 0; k < PIEZAS; k++) c.fillText(horaDe(k), (k % 4) * 256 + 128, Math.floor(k / 4) * 128 + 68);
  return lienzo;
}

export function crearPlaneta({ hero, lienzo, carta, foto, noche, alReservar, alOcultar }) {
  const g = lienzo.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  const p = g && programa(g);
  if (!p) return null;

  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
  const objetos = [...hero.querySelectorAll('[data-prof]')];
  const turnos = Array.from({ length: PIEZAS }, (_, k) => ([2, 9, 17, 24].includes(k) ? 1 : [5, 13, 20, 27].includes(k) ? 0.5 : 0));
  const tinte = Float32Array.from(turnos);
  const inclinacion = { x: 0, y: 0, dx: 0, dy: 0 };
  const lunas = [0.6, 2.9, 4.6];
  let u = {};
  let textura = null;
  let vista = null;
  let escala = 1;
  let calidad = 1;
  let media = 0.016;
  let cuenta = 0;
  let meta = noche ? 1 : 0;
  let mezcla = meta;
  let tiempo = 12;
  let giro = 0.35;
  let actual = 9;
  let brillo = 0.6;
  let mostrando = true;
  let espera = 3;
  let visible = true;
  let cuadro = 0;
  let antes = 0;

  const cargarHoras = () => {
    textura ??= g.createTexture();
    g.bindTexture(g.TEXTURE_2D, textura);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, dibujarHoras());
    g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  };

  const preparar = () => {
    g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const a = g.getAttribLocation(p, 'a');
    g.enableVertexAttribArray(a);
    g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    u = Object.fromEntries(UNIFORMES.map((n) => [n, g.getUniformLocation(p, n)]));
    cargarHoras();
  };

  const ejes = () => {
    const subida = Math.min(1, Math.max(0, -hero.getBoundingClientRect().top / 700));
    const rolido = 0.419 + inclinacion.x * 0.06;
    const alza = 0.43 + inclinacion.y * 0.07 + subida * 0.3;
    const w = [-Math.sin(rolido) * Math.cos(alza), Math.cos(rolido) * Math.cos(alza), Math.sin(alza)];
    const x = [Math.cos(rolido), Math.sin(rolido), 0];
    const v = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]];
    const c = Math.cos(giro);
    const s = Math.sin(giro);
    return { w, u: x.map((_, k) => x[k] * c + v[k] * s), v: x.map((_, k) => v[k] * c - x[k] * s) };
  };
  const punto = (a, radio, e) => [0, 1, 2].map((n) => (e.u[n] * Math.cos(a) + e.v[n] * Math.sin(a)) * radio);
  const angulo = (k) => ((k + 0.5) / PIEZAS - 0.5) * VUELTA;
  const proyectar = (q) => {
    const z = CAMARA / (CAMARA - q[2]);
    return { x: vista.cx + q[0] * z * vista.radio, y: vista.cy - q[1] * z * vista.radio, z: q[2], aumento: z };
  };
  const lugares = () => {
    const e = ejes();
    return turnos.map((estado, k) => ({ k, estado, ...proyectar(punto(angulo(k), RADIO, e)) }));
  };

  const pintar = () => {
    if (!vista) return;
    const e = ejes();
    g.viewport(0, 0, lienzo.width, lienzo.height);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.uniform2f(u.uRes, lienzo.width, lienzo.height);
    g.uniform4f(u.uCard, ...vista.carta.map((n) => n * escala));
    g.uniform1f(u.uCorner, vista.redondeo * escala);
    g.uniform1f(u.uVer, 1);
    g.uniform2f(u.uC, vista.cx * escala, vista.cy * escala);
    g.uniform1f(u.uR, vista.radio * escala);
    g.uniform1f(u.uT, tiempo);
    g.uniform1f(u.uN, mezcla);
    g.uniform3f(u.uU, ...e.u);
    g.uniform3f(u.uV, ...e.v);
    g.uniform3f(u.uW, ...e.w);
    g.uniform1fv(u.uS, tinte);
    g.uniform4f(u.uFoco, ...punto(angulo(actual), RADIO, e), brillo);
    g.uniform4fv(
      u.uLuna,
      lunas.flatMap((a, n) => {
        const l = proyectar(punto(a, ORBITA, e));
        return [l.x * escala, l.y * escala, vista.radio * (0.046 - n * 0.007) * l.aumento * escala, l.z];
      })
    );
    g.drawArrays(g.TRIANGLES, 0, 3);
    objetos.forEach((o) => {
      const k = Number(o.dataset.prof) * 5;
      o.style.transform = `translate3d(${(-inclinacion.x * k).toFixed(2)}px, ${(-inclinacion.y * k).toFixed(2)}px, 0)`;
    });
  };

  const medir = () => {
    escala = Math.min(1.5, window.devicePixelRatio || 1) * calidad;
    lienzo.width = Math.round(lienzo.offsetWidth * escala);
    lienzo.height = Math.round(lienzo.offsetHeight * escala);
    vista = {
      carta: [carta.offsetLeft, carta.offsetTop, carta.offsetWidth, carta.offsetHeight],
      redondeo: parseFloat(getComputedStyle(carta).borderTopLeftRadius) || 0,
      radio: foto.offsetWidth / 5.4,
      cx: foto.offsetLeft,
      cy: foto.offsetTop
    };
    pintar();
  };

  const reservar = (k) => {
    turnos[k] = 1;
    actual = k;
    brillo = 0.2;
    espera = 3.8;
    mostrando = true;
    lugares()
      .filter((x) => x.estado === 1 && x.k !== k && x.z < 0.2)
      .slice(0, 2)
      .forEach((x) => (turnos[x.k] = x.k % 3 ? 0 : 0.5));
    alReservar(k);
  };

  const reservarSolo = () => {
    const libres = lugares().filter((x) => x.estado < 1 && x.k > 1 && x.k < 24 && x.z > 0.7);
    if (libres.length) reservar(libres[Math.floor(Math.random() * libres.length)].k);
    else espera = 0.5;
  };

  const cuidarFluidez = (demora) => {
    media = acercar(media, demora, 0.06);
    cuenta += 1;
    if (cuenta < 50 || media < 0.026 || calidad < 0.64) return;
    calidad *= 0.86;
    cuenta = 0;
    medir();
  };

  const paso = (ahora) => {
    cuadro = 0;
    const demora = (ahora - (antes || ahora)) / 1000;
    const dt = Math.min(0.05, demora);
    antes = ahora;
    if (demora > 0 && demora < 0.4) cuidarFluidez(demora);
    tiempo += dt;
    giro += dt * 0.045;
    lunas.forEach((a, n) => (lunas[n] = a + dt * (0.11 + n * 0.035)));
    brillo = acercar(brillo, mostrando ? 1 : 0.35, Math.min(1, dt * 3));
    mezcla = meta > mezcla ? Math.min(1, mezcla + dt / 1.5) : Math.max(0, mezcla - dt / 1.5);
    inclinacion.x = acercar(inclinacion.x, inclinacion.dx, Math.min(1, dt * 4));
    inclinacion.y = acercar(inclinacion.y, inclinacion.dy, Math.min(1, dt * 4));
    turnos.forEach((t, k) => (tinte[k] = acercar(tinte[k], t, Math.min(1, dt * 7))));
    espera -= dt;
    if (espera <= 0) {
      if (mostrando) {
        mostrando = false;
        espera = 0.9;
        alOcultar();
      } else reservarSolo();
    }
    pintar();
    seguir();
  };

  const seguir = () => {
    if (cuadro) return;
    if (quieto.matches) {
      mezcla = meta;
      tinte.set(turnos);
      pintar();
    } else if (visible && !document.hidden) cuadro = requestAnimationFrame(paso);
  };

  const mover = (e) => {
    if (e.pointerType === 'touch') return;
    const caja = hero.getBoundingClientRect();
    inclinacion.dx = ((e.clientX - caja.left) / caja.width - 0.5) * 2;
    inclinacion.dy = ((e.clientY - caja.top) / caja.height - 0.5) * 2;
  };
  const salir = () => {
    inclinacion.dx = inclinacion.dy = 0;
  };
  const tocar = (e) => {
    if (e.target.closest('a, button')) return;
    const caja = lienzo.getBoundingClientRect();
    const [cerca] = lugares()
      .map((x) => ({ ...x, d: Math.hypot(x.x - (e.clientX - caja.left), x.y - (e.clientY - caja.top)) }))
      .filter((x) => x.estado < 1 && x.d < vista.radio * 0.2)
      .sort((a, b) => a.d - b.d);
    if (!cerca) return;
    reservar(cerca.k);
    seguir();
  };
  const perder = (e) => {
    e.preventDefault();
    cancelAnimationFrame(cuadro);
    cuadro = 0;
    delete hero.dataset.vivo;
  };

  const tamanio = new ResizeObserver(medir);
  const mira = new IntersectionObserver(([x]) => {
    visible = x.isIntersecting;
    seguir();
  });
  preparar();
  medir();
  tamanio.observe(hero);
  mira.observe(hero);
  document.addEventListener('visibilitychange', seguir);
  hero.addEventListener('pointermove', mover);
  hero.addEventListener('pointerleave', salir);
  hero.addEventListener('click', tocar);
  lienzo.addEventListener('webglcontextlost', perder);
  document.fonts
    ?.load('700 84px Inter')
    .then(() => {
      cargarHoras();
      pintar();
    })
    .catch(() => {});
  hero.dataset.vivo = '';
  seguir();

  return {
    anochecer(si) {
      meta = si ? 1 : 0;
      seguir();
    },
    cerrar() {
      cancelAnimationFrame(cuadro);
      cuadro = -1;
      tamanio.disconnect();
      mira.disconnect();
      document.removeEventListener('visibilitychange', seguir);
      hero.removeEventListener('pointermove', mover);
      hero.removeEventListener('pointerleave', salir);
      hero.removeEventListener('click', tocar);
      lienzo.removeEventListener('webglcontextlost', perder);
      delete hero.dataset.vivo;
    }
  };
}
