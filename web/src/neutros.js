const NEUTROS = {
  claro: {
    surface: '#ffffff',
    'surface-dim': '#e4e6ea',
    'surface-bright': '#ffffff',
    'on-surface': '#121316',
    'on-surface-variant': '#5a5d65',
    'surface-container-lowest': '#ffffff',
    'surface-container-low': '#f5f6f8',
    'surface-container': '#f2f3f5',
    'surface-container-high': '#eaecef',
    'surface-container-highest': '#e3e5e9',
    outline: '#8b8e97',
    'outline-variant': '#dfe1e6',
    'inverse-surface': '#1c1d21',
    'inverse-on-surface': '#f5f5f7'
  },
  oscuro: {
    surface: '#0b0b0d',
    'surface-dim': '#0b0b0d',
    'surface-bright': '#2f3037',
    'on-surface': '#f5f5f7',
    'on-surface-variant': '#a6a8b0',
    'surface-container-lowest': '#222327',
    'surface-container-low': '#141518',
    'surface-container': '#17181b',
    'surface-container-high': '#222327',
    'surface-container-highest': '#2c2d33',
    outline: '#777a83',
    'outline-variant': '#2e3036',
    'inverse-surface': '#f5f5f7',
    'inverse-on-surface': '#1c1d21'
  }
};

export const neutrosDe = (modo) => Object.fromEntries(Object.entries(NEUTROS[modo]).map(([k, v]) => [`--${k}`, v]));

export function pintar(vars, modo) {
  const raiz = document.documentElement;
  Object.entries(vars).forEach(([k, v]) => raiz.style.setProperty(k, v));
  raiz.style.colorScheme = modo === 'oscuro' ? 'dark' : 'light';
  raiz.dataset.tema = modo;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--barra'] ?? vars['--surface']);
}
