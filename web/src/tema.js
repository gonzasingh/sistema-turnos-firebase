import { Hct, SchemeFidelity, argbFromHex, hexFromArgb } from '@material/material-color-utilities';
import { neutrosDe, pintar } from './neutros.js';

const ROLES = ['primary', 'onPrimary', 'inversePrimary', 'secondary', 'onSecondary', 'error', 'onError', 'errorContainer', 'onErrorContainer'];
const AMANECER = 38;

const aGuion = (s) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const color = (tinte, croma, tono) => hexFromArgb(Hct.from((tinte + 360) % 360, croma, tono).toInt());

function cieloDe({ hue, chroma }, oscuro) {
  const acento = { '--coral': color(AMANECER + 8, 62, 67), '--sobre-coral': color(AMANECER, 24, 9) };
  if (oscuro) {
    return {
      ...acento,
      '--c1': color(hue, Math.min(chroma, 24), 7),
      '--c2': color(hue, Math.min(chroma, 42), 19),
      '--c3': color(AMANECER, 58, 46),
      '--c4': color(AMANECER + 16, 48, 76),
      '--tertiary': color(AMANECER + 10, 44, 78),
      '--on-tertiary': color(AMANECER, 40, 15),
      '--tertiary-container': color(AMANECER + 6, 34, 23),
      '--on-tertiary-container': color(AMANECER + 10, 20, 89)
    };
  }
  return {
    ...acento,
    '--c1': color(hue, Math.max(chroma, 12), 35),
    '--c2': color(hue, Math.max(chroma, 12), 48),
    '--c3': color(AMANECER, 46, 74),
    '--c4': color(AMANECER + 24, 34, 86),
    '--tertiary': color(AMANECER + 6, 70, 44),
    '--on-tertiary': '#ffffff',
    '--tertiary-container': color(AMANECER + 12, 18, 91),
    '--on-tertiary-container': color(AMANECER, 54, 27)
  };
}

export function variablesDeTema(colores) {
  const oscuro = colores?.tema === 'oscuro';
  const marca = colores?.marca ?? '#6750A4';
  const base = Hct.fromInt(argbFromHex(marca));
  const esquema = new SchemeFidelity(base, oscuro, 0, '2025');
  const tinte = base.hue > 245 && base.hue < 290 ? base.hue - 14 : base.hue;
  const suave = oscuro ? color(tinte, Math.min(base.chroma, 26), 19) : color(tinte, Math.min(base.chroma, 15), 92);
  const sobreSuave = oscuro ? color(tinte, Math.min(base.chroma, 30), 86) : color(tinte, Math.min(base.chroma, 56), 30);
  const vars = neutrosDe(oscuro ? 'oscuro' : 'claro');
  for (const rol of ROLES) vars[`--${aGuion(rol)}`] = hexFromArgb(esquema[rol]);
  Object.assign(vars, cieloDe(base, oscuro), {
    '--primary-container': suave,
    '--on-primary-container': sobreSuave,
    '--secondary-container': suave,
    '--on-secondary-container': sobreSuave,
    '--marca': marca,
    '--acento': hexFromArgb(esquema.primaryContainer),
    '--sobre-acento': Hct.fromInt(esquema.primaryContainer).tone < 62 ? '#ffffff' : '#121316',
    '--sobre-marca': base.tone < 62 ? '#ffffff' : '#121316'
  });
  return { vars, oscuro, fondo: vars['--surface'] };
}

export function aplicarTema(colores) {
  const { vars, oscuro } = variablesDeTema(colores);
  pintar(vars, oscuro ? 'oscuro' : 'claro');
}

export function aplicarIcono(negocio) {
  let href = negocio?.logo?.startsWith('data:image/') ? negocio.logo : null;
  if (!href && negocio?.logoSvg && negocio.logo !== '') {
    const { vars } = variablesDeTema(negocio.colores);
    const svg = negocio.logoSvg
      .replaceAll('currentColor', vars['--marca'])
      .replace(/var\(--logo-fondo,\s*#[0-9a-f]+\)/gi, vars['--sobre-marca']);
    href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
  let link = document.querySelector('link[rel="icon"]');
  if (!href) href = '/favicon.svg';
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.append(link);
  }
  link.removeAttribute('type');
  link.href = href;
}
