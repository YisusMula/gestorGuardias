'use strict';
/**
 * Servidor de DESARROLLO: sirve web/ y ejecuta el backend .gs en Node con datos de demostración en memoria.
 * Nunca usar en producción. Uso: npm run dev  (http://localhost:8080)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { crearEntornoDemo, PASSWORD_DEMO } = require('./semilla');

const PUERTO = Number(process.env.PORT || 8080);
const RAIZ = path.join(__dirname, '..', 'web');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.md': 'text/plain; charset=utf-8', '.pdf': 'application/pdf'
};

const env = crearEntornoDemo({ urlWeb: `http://localhost:${PUERTO}/` });

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api' && req.method === 'POST') {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; if (cuerpo.length > 1e6) req.destroy(); });
    req.on('end', () => {
      const salida = env.contexto.doPost({ postData: { contents: cuerpo } });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(salida.getContent());
    });
    return;
  }
  if (url.pathname === '/dev/correos') { // solo desarrollo: bandeja de salida simulada
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(env.correos));
    return;
  }
  let ruta = path.normalize(path.join(RAIZ, decodeURIComponent(url.pathname)));
  if (!ruta.startsWith(RAIZ)) { res.writeHead(403); res.end(); return; }
  if (fs.existsSync(ruta) && fs.statSync(ruta).isDirectory()) ruta = path.join(ruta, 'index.html');
  fs.readFile(ruta, (err, datos) => {
    if (err) { res.writeHead(404); res.end('No encontrado'); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(datos);
  });
});

servidor.listen(PUERTO, () => {
  console.log(`Gestor de guardias (desarrollo) en http://localhost:${PUERTO}`);
  console.log(`Usuarios demo: sa@demo.es, admin@demo.es, medico1@demo.es, enfermera1@demo.es… Contraseña: ${PASSWORD_DEMO}`);
  console.log('Correos enviados: http://localhost:' + PUERTO + '/dev/correos');
});
module.exports = servidor;
