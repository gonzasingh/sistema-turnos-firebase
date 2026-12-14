// Los colores de Sa-Turno ya calculados, así la página principal no carga el generador de temas.
const COLORES = {
  primary: '#ffb953',
  'on-primary': '#452b00',
  'primary-container': '#633f00',
  'on-primary-container': '#ffddb4',
  'inverse-primary': '#835500',
  secondary: '#bec7d5',
  'on-secondary': '#29313c',
  'secondary-container': '#3f4753',
  'on-secondary-container': '#dae3f1',
  tertiary: '#e0c291',
  'on-tertiary': '#3f2d09',
  'tertiary-container': '#58441e',
  'on-tertiary-container': '#fddeab',
  error: '#ffb4ab',
  'on-error': '#690005',
  'error-container': '#93000a',
  'on-error-container': '#ffdad6',
  surface: '#111318',
  'surface-dim': '#111318',
  'surface-bright': '#37393e',
  'on-surface': '#e1e2e9',
  'on-surface-variant': '#c2c7d1',
  'surface-container-lowest': '#0c0e13',
  'surface-container-low': '#191c20',
  'surface-container': '#1d2024',
  'surface-container-high': '#272a2f',
  'surface-container-highest': '#32353a',
  outline: '#8c919a',
  'outline-variant': '#42474f',
  'inverse-surface': '#e1e2e9',
  'inverse-on-surface': '#2e3035',
  marca: '#ffb953',
  acento: '#ffb953',
  'sobre-acento': '#452b00'
};

export function aplicarMarca(titulo) {
  const raiz = document.documentElement;
  Object.entries(COLORES).forEach(([k, v]) => raiz.style.setProperty(`--${k}`, v));
  raiz.style.colorScheme = 'dark';
  raiz.dataset.tema = 'oscuro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORES.surface);
  const icono = document.querySelector('link[rel="icon"]');
  if (icono) icono.href = '/favicon.svg';
  document.title = titulo;
}
