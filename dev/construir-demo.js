'use strict';
/**
 * Construye una versión de DEMOSTRACIÓN autónoma (sin servidor): la web + el backend real
 * ejecutándose en el navegador con datos de ejemplo. Uso: node dev/construir-demo.js [carpeta-salida]
 */
const fs = require('fs');
const path = require('path');
const { derivarPassword } = require('./gas-mock');

const RAIZ = path.join(__dirname, '..');
const SALIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'demo-build'));
const WEB = path.join(RAIZ, 'web');

fs.rmSync(SALIDA, { recursive: true, force: true });
fs.cpSync(WEB, SALIDA, { recursive: true, filter: (f) => !f.endsWith('sw.js') });

const backend = fs.readdirSync(path.join(RAIZ, 'backend')).filter((f) => f.endsWith('.gs')).sort()
  .map((f) => `// ===== backend/${f} =====\n` + fs.readFileSync(path.join(RAIZ, 'backend', f), 'utf8')).join('\n');
let demo = fs.readFileSync(path.join(__dirname, 'demo', 'demo-navegador.js'), 'utf8');
demo = demo.replace('/*__BACKEND__*/', () => backend).replace('__PW_DEMO__', derivarPassword('demo-guardias-2026'));
fs.writeFileSync(path.join(SALIDA, 'js', 'demo.js'), demo);
fs.copyFileSync(path.join(__dirname, 'demo', 'demo.css'), path.join(SALIDA, 'css', 'demo.css'));
// El servicio de artefactos no admite bytes de control en archivos de texto: pdf.js lleva algunos dentro de
// cadenas literales; se sustituyen por su secuencia de escape equivalente (\xHH), sin cambiar el comportamiento.
for (const f of ['pdf.min.js', 'pdf.worker.min.js']) {
  const ruta = path.join(SALIDA, 'vendor', 'pdfjs', f);
  const original = fs.readFileSync(ruta, 'utf8');
  const limpio = original.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g,
    (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'));
  fs.writeFileSync(ruta, limpio);
}
// PDFs de ejemplo para probar la importación (se generan con dev/ejemplos/generar-cuadrantes.js)
fs.mkdirSync(path.join(SALIDA, 'ejemplos'), { recursive: true });
for (const f of fs.readdirSync(path.join(__dirname, 'ejemplos')).filter((x) => x.endsWith('.pdf'))) {
  fs.copyFileSync(path.join(__dirname, 'ejemplos', f), path.join(SALIDA, 'ejemplos', f));
}

let html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
html = html
  .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  .replace('<title>Gestor de guardias</title>', '<title>Gestor de guardias (demo)</title>')
  .replace('<link rel="stylesheet" href="css/app.css">',
    '<link rel="stylesheet" href="css/app.css">\n  <link rel="stylesheet" href="css/demo.css">\n  <script src="js/demo.js"></script>');
fs.writeFileSync(path.join(SALIDA, 'index.html'), html);
console.log('Demo generada en ' + SALIDA);
