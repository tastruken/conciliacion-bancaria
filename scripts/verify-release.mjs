import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const ZIP_NAME = 'conciliacion-bancaria-deploy.zip';

function run(cmd, label) {
  console.log(`\n▶ ${label}...`);
  execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
}

function assert(condition, message) {
  if (!condition) {
    console.error(`\n❌ FALLO DE AUDITORÍA: ${message}`);
    process.exit(1);
  }
  console.log(`✓ ${message}`);
}

// 1. Unit & regression tests
run('npm.cmd test', '1/4 Ejecutando pruebas unitarias y de regresión (Vitest)');

// 2. Strict TypeScript check + Vite production build
run('npm.cmd run build', '2/4 Compilando TypeScript + Vite build');

// 3. Automated deploy & privacy audit on dist/
console.log('\n▶ 3/4 Auditando bundle de producción (dist/)...');
assert(fs.existsSync(INDEX_HTML), 'dist/index.html existe');
const html = fs.readFileSync(INDEX_HTML, 'utf8');
assert(
  html.includes('./assets/') && !html.includes('src="/assets/') && !html.includes('href="/assets/'),
  'dist/index.html usa rutas relativas (./assets/...) compatibles con raíz y subcarpetas'
);

const assetsDir = path.join(DIST_DIR, 'assets');
const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
assert(jsFiles.length > 0, `Bundle JS generado (${jsFiles.join(', ')})`);

for (const jsFile of jsFiles) {
  const content = fs.readFileSync(path.join(assetsDir, jsFile), 'utf8');
  const forbidden = ['fetch("http', "fetch('http", 'axios.get(', 'axios.post('];
  const found = forbidden.find((token) => content.includes(token));
  assert(!found, `${jsFile} verificado 100% local sin llamadas HTTP externas`);
}

// 4. Regenerate clean server deployment zip (excluding node_modules, .agents, and itself)
console.log(`\n▶ 4/4 Regenerando paquete de despliegue ${ZIP_NAME}...`);
const psCmd = [
  "$ProgressPreference = 'SilentlyContinue'",
  `$dest = '${ZIP_NAME}'`,
  'if (Test-Path $dest) { Remove-Item $dest -Force }',
  "$exclude = @('node_modules', '.agents', '.git', $dest)",
  '$items = Get-ChildItem -Force | Where-Object { $_.Name -notin $exclude }',
  'Compress-Archive -Path $items.FullName -DestinationPath $dest -Force',
].join('; ');

execSync(`powershell -NoProfile -Command "${psCmd}"`, { cwd: ROOT, stdio: 'inherit' });

const zipStat = fs.statSync(path.join(ROOT, ZIP_NAME));
assert(
  zipStat.size > 50_000,
  `${ZIP_NAME} regenerado correctamente (${zipStat.size.toLocaleString('es-CL')} bytes)`
);

console.log('\n✅ VERIFICACIÓN COMPLETA EXITOSA — Listo para producción.\n');
