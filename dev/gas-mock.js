'use strict';
/**
 * Simulador mínimo de Google Apps Script para ejecutar backend/*.gs en Node.
 * Solo implementa las APIs que usa el backend; cualquier otra fallará (a propósito).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DIR_BACKEND = path.join(__dirname, '..', 'backend');

function aBytesConSigno(buf) {
  return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
}

class Rango {
  constructor(hoja, fila, col, nf, nc) {
    if (fila < 1 || col < 1 || nf < 1 || nc < 1 || fila + nf - 1 > hoja.maxRows) {
      throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    }
    Object.assign(this, { hoja, fila, col, nf, nc });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nf; r++) {
      const fila = this.hoja.datos[this.fila - 1 + r] || [];
      const vals = [];
      for (let c = 0; c < this.nc; c++) {
        const v = fila[this.col - 1 + c];
        vals.push(v === undefined ? '' : v);
      }
      out.push(vals);
    }
    return out;
  }
  setValues(valores) {
    if (valores.length !== this.nf || valores.some((f) => f.length !== this.nc)) {
      throw new Error('The number of rows or columns in the data does not match the range.');
    }
    for (let r = 0; r < this.nf; r++) {
      const idx = this.fila - 1 + r;
      while (this.hoja.datos.length <= idx) this.hoja.datos.push([]);
      for (let c = 0; c < this.nc; c++) {
        let v = valores[r][c];
        if (typeof v === 'string' && v.startsWith("'")) v = v.substring(1); // apóstrofo = texto literal
        else if (typeof v === 'string' && /^[=+]/.test(v)) {
          this.hoja.libro.formulas.push(v); // detectaría una inyección de fórmula
          v = '#FORMULA';
        }
        this.hoja.datos[idx][this.col - 1 + c] = v;
      }
    }
    return this;
  }
  clearContent() {
    for (let r = 0; r < this.nf; r++) {
      const fila = this.hoja.datos[this.fila - 1 + r];
      if (fila) for (let c = 0; c < this.nc; c++) fila[this.col - 1 + c] = '';
    }
    return this;
  }
  setNumberFormat() { return this; }
  setFontWeight() { return this; }
}

class Hoja {
  constructor(libro, nombre) {
    this.libro = libro;
    this.nombre = nombre;
    this.datos = [];
    this.maxRows = 1000;
  }
  getName() { return this.nombre; }
  getLastRow() {
    for (let i = this.datos.length - 1; i >= 0; i--) {
      if ((this.datos[i] || []).some((v) => v !== '' && v !== undefined)) return i + 1;
    }
    return 0;
  }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_despues, n) { this.maxRows += n; }
  getRange(fila, col, nf, nc) { return new Rango(this, fila, col, nf || 1, nc || 1); }
  deleteRow(fila) { this.datos.splice(fila - 1, 1); this.maxRows -= 1; }
  deleteRows(fila, n) {
    if (fila < 2 || n < 1 || fila + n - 1 > this.maxRows) throw new Error('Those rows are out of bounds.');
    this.datos.splice(fila - 1, n); this.maxRows -= n;
  }
  setFrozenRows() {}
}

class Libro {
  constructor() { this.hojas = {}; this.formulas = []; }
  getSheetByName(n) { return this.hojas[n] || null; }
  insertSheet(n) { this.hojas[n] = new Hoja(this, n); return this.hojas[n]; }
}

function formatDate(fecha, zona, patron) {
  const partes = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(fecha).forEach((p) => { partes[p.type] = p.value; });
  if (patron !== "yyyy-MM-dd'T'HH:mm") throw new Error('Patrón no soportado en el simulador: ' + patron);
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}`;
}

/** Crea un entorno aislado con el backend cargado. */
function crearEntorno(opciones = {}) {
  const libro = new Libro();
  const correos = [];
  const propiedades = {};
  const cache = new Map();
  const ahora = () => (opciones.reloj ? opciones.reloj() : Date.now());

  const globales = {
    SpreadsheetApp: { getActiveSpreadsheet: () => libro, flush: () => {} },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, valor) => aBytesConSigno(crypto.createHash(alg).update(String(valor), 'utf8').digest()),
      computeHmacSha256Signature: (valor, clave) =>
        aBytesConSigno(crypto.createHmac('sha256', String(clave)).update(String(valor), 'utf8').digest()),
      formatDate,
      sleep: () => {}
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const e = cache.get(k);
          if (!e || e.expira < ahora()) return null;
          return e.v;
        },
        put: (k, v, s) => { cache.set(k, { v: String(v), expira: ahora() + Math.min(s || 600, 21600) * 1000 }); },
        remove: (k) => { cache.delete(k); }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in propiedades ? propiedades[k] : null),
        setProperty: (k, v) => { propiedades[k] = String(v); }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    MailApp: { sendEmail: (m) => { if (opciones.correoFalla) throw new Error('cuota'); correos.push({ ...m }); } },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ contenido: s, setMimeType() { return this; }, getContent() { return this.contenido; } })
    },
    Logger: { log: (...a) => { if (opciones.verbose) console.log('[Logger]', ...a); } },
    console: opciones.verbose ? console : { log() {}, error() {}, warn() {} },
    Session: { getScriptTimeZone: () => 'Europe/Madrid' }
  };

  const contexto = vm.createContext(globales);
  if (opciones.reloj) {
    // Sustituye Date.now y new Date() sin argumentos dentro del entorno
    vm.runInContext(`(function(){ const D = Date; const ahora = __reloj;
      class FakeDate extends D { constructor(...a){ if(a.length===0) super(ahora()); else super(...a);} static now(){ return ahora(); } }
      Date = FakeDate; })();`, Object.assign(contexto, { __reloj: opciones.reloj }));
  }
  // Orden alfabético, como el peor caso del editor de Apps Script
  fs.readdirSync(DIR_BACKEND).filter((f) => f.endsWith('.gs')).sort().forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(DIR_BACKEND, f), 'utf8'), contexto, { filename: f });
  });

  return {
    contexto,
    libro,
    correos,
    propiedades,
    cache,
    /** Llama a la API como lo haría el navegador. */
    llamar(accion, datos, token) {
      const cuerpo = JSON.stringify({ accion, datos, token });
      const salida = contexto.doPost({ postData: { contents: cuerpo } });
      return JSON.parse(salida.getContent());
    },
    bruto(cuerpo) {
      return JSON.parse(contexto.doPost({ postData: { contents: cuerpo } }).getContent());
    },
    filas(hoja) {
      contexto.reiniciarCachePeticion_();
      return contexto.tabla_(hoja).todas();
    }
  };
}

// Derivación de contraseña idéntica a la del navegador (web/js/crypto.js)
const SAL_GLOBAL = 'gestor-guardias|v1';
const ITERACIONES = 150000;
function derivarPassword(password) {
  return crypto.pbkdf2Sync(password.normalize('NFKC'), SAL_GLOBAL, ITERACIONES, 32, 'sha256').toString('hex');
}

/** Extrae el token de un enlace de un correo. */
function tokenDeCorreo(correo) {
  const m = /#\/restablecer\?token=([0-9a-f]{64})/.exec(correo.htmlBody);
  return m ? m[1] : null;
}

module.exports = { crearEntorno, derivarPassword, tokenDeCorreo, SAL_GLOBAL, ITERACIONES };
