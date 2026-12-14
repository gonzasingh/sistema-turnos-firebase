// Los negocios de negocios/*.json, solo para la demo local: nunca van en la web publicada.
const configs = import.meta.glob('../../../negocios/*.json', { eager: true, import: 'default' });
const logos = import.meta.glob('../../../negocios/logos/*.svg', { eager: true, query: '?raw', import: 'default' });

export const muestras = Object.values(configs).map((c) => ({ ...c, logo: undefined, logoSvg: logos[`../../../negocios/logos/${c.logo}`] ?? null }));
