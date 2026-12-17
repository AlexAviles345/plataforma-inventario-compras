// Acota la excepción temporal de tar en audit-ci.jsonc: solo es válida mientras
// tar llegue a producción a través de @confluentinc/kafka-javascript, que lo usa
// al construir la imagen para desempaquetar el binario de librdkafka. Si otra
// dependencia de producción incorpora tar, la auditoría falla.
import { execFileSync } from 'node:child_process';

const ALLOWED_ROOT = '@confluentinc/kafka-javascript';

const npm = process.env.npm_execpath;
if (!npm) {
  console.error('Ejecuta este script mediante npm run audit:production.');
  process.exit(1);
}

let output;
try {
  output = execFileSync(
    process.execPath,
    [npm, 'ls', 'tar', '--omit=dev', '--all', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
} catch (error) {
  output = error.stdout;
}

const tree = JSON.parse(output || '{}');
const tarPaths = [];
const walk = (dependencies = {}, ancestors = []) => {
  for (const [name, node] of Object.entries(dependencies)) {
    const path = [...ancestors, name];
    if (name === 'tar') tarPaths.push(path);
    walk(node.dependencies, path);
  }
};
walk(tree.dependencies);

const outside = tarPaths.filter((path) => path[0] !== ALLOWED_ROOT);
if (outside.length > 0) {
  console.error(
    `tar llega a producción fuera de ${ALLOWED_ROOT}; la excepción de audit-ci no cubre:`,
  );
  for (const path of outside) console.error(`  ${path.join(' > ')}`);
  process.exit(1);
}

console.log(
  tarPaths.length > 0
    ? `tar solo llega a producción mediante ${ALLOWED_ROOT} (${tarPaths.length} rutas).`
    : `tar ya no está en producción: retira su excepción de audit-ci.jsonc.`,
);
