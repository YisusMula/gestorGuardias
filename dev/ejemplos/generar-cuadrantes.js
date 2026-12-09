'use strict';
/**
 * Genera PDFs de ejemplo de un cuadrante (con el personal de demostración) en los tres formatos que
 * reconoce el importador: listado por días, tabla persona × día y calendario mensual.
 * Uso: node dev/ejemplos/generar-cuadrantes.js [AAAA-MM] [carpeta-salida]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [anio, mes] = (process.argv[2] || '2027-04').split('-').map(Number);
const SALIDA = path.resolve(process.argv[3] || __dirname);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

const MEDICOS = [
  { largo: 'García Pérez, Luis', corto: 'L. García' },
  { largo: 'López Sanz, Marta', corto: 'M. López' },
  { largo: 'Martín Gil, Jorge', corto: 'J. Martín' },
  { largo: 'Castro Ruiz, Elena', corto: 'E. Castro' },
  { largo: 'Soler Amat, Beatriz', corto: 'B. Soler' }
];
const ENFERMERIA = [
  { largo: 'Romero Vega, Lucía', corto: 'L. Romero' },
  { largo: 'Navarro Cruz, Pablo', corto: 'P. Navarro' },
  { largo: 'Ibáñez Sala, Carmen', corto: 'C. Ibáñez' },
  { largo: 'Admin Ruiz, Ana', corto: 'A. Admin' }
];

const diasMes = new Date(anio, mes, 0).getDate();
const dias = Array.from({ length: diasMes }, (_, i) => {
  const d = new Date(anio, mes - 1, i + 1);
  return { n: i + 1, semana: d.getDay(), medico: MEDICOS[i % MEDICOS.length], enfermeria: ENFERMERIA[i % ENFERMERIA.length] };
});
const titulo = `CUADRANTE DE GUARDIAS DE ATENCIÓN CONTINUADA — ${MESES[mes - 1].toUpperCase()} ${anio}`;
const p2 = (n) => String(n).padStart(2, '0');

const estilo = `<style>
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; margin: 0; }
  h1 { font-size: 14px; margin: 0 0 4px; } p { margin: 0 0 8px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #888; padding: 3px 4px; }
  th { background: #e5e7eb; }
</style>`;

function htmlLista() {
  const filas = dias.map((d) => `<tr><td>${DIAS[d.semana]} ${p2(d.n)}/${p2(mes)}/${anio}</td><td>${d.medico.largo}</td><td>${d.enfermeria.largo}</td></tr>`).join('');
  return `${estilo}<h1>${titulo}</h1><p>Punto de Atención Continuada · Centro de Salud Demo</p>
    <table><thead><tr><th>Fecha</th><th>Medicina</th><th>Enfermería</th></tr></thead><tbody>${filas}</tbody></table>
    <p style="margin-top:12px">Fdo.: Jefe de Zona Básica</p>`;
}

function htmlMatriz() {
  const personas = [...MEDICOS.map((p, k) => ({ ...p, k, cat: 'm' })), ...ENFERMERIA.map((p, k) => ({ ...p, k, cat: 'e' }))];
  const cab = dias.map((d) => `<th>${d.n}</th>`).join('');
  const ini = dias.map((d) => `<th>${'DLMXJVS'[d.semana]}</th>`).join('');
  const filas = personas.map((p) => {
    let total = 0;
    const celdas = dias.map((d, i) => {
      const guardia = p.cat === 'm' ? d.medico === MEDICOS[p.k] : d.enfermeria === ENFERMERIA[p.k];
      const ayer = i > 0 && (p.cat === 'm' ? dias[i - 1].medico === MEDICOS[p.k] : dias[i - 1].enfermeria === ENFERMERIA[p.k]);
      if (guardia) total++;
      return `<td style="text-align:center">${guardia ? 'G' : ayer ? 'L' : ''}</td>`;
    }).join('');
    return `<tr><td style="white-space:nowrap">${p.largo.toUpperCase()}</td>${celdas}<td>${total}</td></tr>`;
  }).join('');
  return `${estilo}<style>th,td{padding:2px 1px;font-size:8px}</style><h1>${titulo}</h1><p>G = guardia · L = libranza</p>
    <table><thead><tr><th>PROFESIONAL</th>${cab}<th>Total</th></tr><tr><th></th>${ini}<th></th></tr></thead><tbody>${filas}</tbody></table>`;
}

function htmlCalendario() {
  const primero = (new Date(anio, mes - 1, 1).getDay() + 6) % 7; // lunes = 0
  const celdas = [];
  for (let i = 0; i < primero; i++) celdas.push('<td></td>');
  for (const d of dias) {
    celdas.push(`<td style="height:70px;vertical-align:top"><div style="font-weight:bold">${d.n}</div><div>${d.medico.corto}</div><div>${d.enfermeria.corto}</div></td>`);
  }
  while (celdas.length % 7) celdas.push('<td></td>');
  const semanas = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(`<tr>${celdas.slice(i, i + 7).join('')}</tr>`);
  const cab = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((n) => `<th>${n}</th>`).join('');
  return `${estilo}<h1>${titulo}</h1><p>Medicina (primera línea) y Enfermería (segunda línea)</p>
    <table style="table-layout:fixed"><thead><tr>${cab}</tr></thead><tbody>${semanas.join('')}</tbody></table>`;
}

(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  const sufijo = `${anio}-${p2(mes)}`;
  for (const [nombre, html, apaisado] of [['lista', htmlLista(), false], ['matriz', htmlMatriz(), true], ['calendario', htmlCalendario(), true]]) {
    await pagina.setContent(`<!doctype html><html lang="es"><meta charset="utf-8"><body>${html}</body></html>`);
    const archivo = path.join(SALIDA, `cuadrante-${nombre}-${sufijo}.pdf`);
    await pagina.pdf({ path: archivo, format: 'A4', landscape: apaisado, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
    console.log('Generado', archivo);
  }
  await navegador.close();
})();
