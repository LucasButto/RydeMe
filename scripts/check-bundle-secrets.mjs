// Falla el build si la key de ORS (o su nombre) aparece en el bundle del cliente.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
if (!existsSync(dist)) {
  console.error(`No existe ${dist}/`);
  process.exit(1);
}

function readEnvKey() {
  if (process.env.ORS_API_KEY) return process.env.ORS_API_KEY;
  for (const f of ['.env.local', '.env', '.env.production', '.env.production.local']) {
    if (!existsSync(f)) continue;
    const m = readFileSync(f, 'utf8').match(/^ORS_API_KEY\s*=\s*"?([^"\r\n]*)"?/m);
    if (m && m[1]) return m[1].trim();
  }
  return '';
}

const needles = ['ORS_API_KEY', 'api.openrouteservice.org', 'api.heigit.org'];
const key = readEnvKey();
if (key) needles.push(key);

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|css|html|json|webmanifest|map)$/.test(name)) files.push(p);
  }
})(dist);

const leaks = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  for (const n of needles) if (text.includes(n)) leaks.push(`${f}: contiene ${n === key ? 'el valor de ORS_API_KEY' : n}`);
}
if (leaks.length) {
  console.error('✖ Secretos en el bundle del cliente:\n' + leaks.join('\n'));
  process.exit(1);
}
console.log(`✔ Sin secretos de ORS en ${files.length} archivos de ${dist}/`);
