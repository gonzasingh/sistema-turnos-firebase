import { Hct, SchemeFidelity, argbFromHex, hexFromArgb } from '@material/material-color-utilities';

const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer', 'inversePrimary',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'surface', 'surfaceDim', 'surfaceBright', 'onSurface', 'onSurfaceVariant',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'outline', 'outlineVariant', 'inverseSurface', 'inverseOnSurface', 'scrim', 'shadow'
];

const aGuion = (s) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

export function variablesDeTema(colores) {
  const oscuro = colores?.tema === 'oscuro';
  const esquema = new SchemeFidelity(Hct.fromInt(argbFromHex(colores?.marca ?? '#6750A4')), oscuro, 0, '2025');
  const vars = {};
  for (const rol of ROLES) vars[`--${aGuion(rol)}`] = hexFromArgb(esquema[rol]);
  vars['--marca'] = colores?.marca ?? '#6750A4';
  vars['--acento'] = vars['--primary-container'];
  vars['--sobre-acento'] = vars['--on-primary-container'];
  return { vars, oscuro, fondo: vars['--surface'] };
}

export function aplicarTema(colores) {
  const { vars, oscuro, fondo } = variablesDeTema(colores);
  const raiz = document.documentElement;
  Object.entries(vars).forEach(([k, v]) => raiz.style.setProperty(k, v));
  raiz.style.colorScheme = oscuro ? 'dark' : 'light';
  raiz.dataset.tema = oscuro ? 'oscuro' : 'claro';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fondo);
}

export function aplicarIcono(negocio) {
  let href = negocio?.logo?.startsWith('data:image/') ? negocio.logo : null;
  if (!href && negocio?.logoSvg && negocio.logo !== '') {
    const { vars } = variablesDeTema(negocio.colores);
    const svg = negocio.logoSvg
      .replaceAll('currentColor', vars['--primary-container'])
      .replace(/var\(--logo-fondo,\s*#[0-9a-f]+\)/gi, vars['--surface']);
    href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  let link = document.querySelector('link[rel="icon"]');
  if (!href) return link?.remove();
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.append(link);
  }
  link.removeAttribute('type');
  link.href = href;
}
