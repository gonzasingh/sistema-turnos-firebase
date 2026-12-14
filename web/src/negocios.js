// Negocios de ejemplo, solo para la demo: la web real los lee de la base.
import { vocabulario } from '../../compartido/vocabulario.js';

const configs = import.meta.glob('../../negocios/*.json', { eager: true, import: 'default' });
const logos = import.meta.glob('../../negocios/logos/*.svg', { eager: true, query: '?raw', import: 'default' });

export const negocios = Object.fromEntries(
  Object.values(configs).map((c) => [
    c.id,
    {
      ...c,
      logoSvg: logos[`../../negocios/logos/${c.logo}`] ?? null,
      voc: vocabulario(c)
    }
  ])
);
