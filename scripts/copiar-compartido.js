import { cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'functions', 'compartido');
rmSync(destino, { recursive: true, force: true });
cpSync(join(raiz, 'compartido'), destino, { recursive: true });
console.log('compartido/ copiado a functions/');
