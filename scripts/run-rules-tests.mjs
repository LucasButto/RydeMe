// Corre los tests de reglas de Firestore dentro del emulador.
// El emulador necesita Java 21+: usa JAVA_HOME, el java del PATH o un JDK portable en .tools/.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';

const env = { ...process.env };
const hasJava = spawnSync('java', ['-version'], { shell: true }).status === 0;
if (!hasJava && !env.JAVA_HOME) {
  const tools = resolve('.tools');
  const jdk = existsSync(tools) && readdirSync(tools).find((d) => /jdk/i.test(d));
  if (jdk) {
    env.JAVA_HOME = join(tools, jdk);
    env.PATH = `${join(env.JAVA_HOME, 'bin')}${delimiter}${env.PATH}`;
  } else {
    console.error('✖ El emulador de Firestore necesita Java 21+. Instalalo o definí JAVA_HOME (ver README).');
    process.exit(1);
  }
} else if (env.JAVA_HOME) {
  env.PATH = `${join(env.JAVA_HOME, 'bin')}${delimiter}${env.PATH}`;
}

const res = spawnSync(
  'npx',
  ['firebase', 'emulators:exec', '--only', 'firestore', '--project', 'demo-rydeme', '"npx vitest run --config vitest.rules.config.ts"'],
  { stdio: 'inherit', shell: true, env },
);
process.exit(res.status ?? 1);
