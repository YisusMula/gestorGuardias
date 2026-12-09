/*
 * MODO DEMOSTRACIÓN (solo para la demo publicada; nunca en producción).
 * Ejecuta el backend real (backend/*.gs) dentro del navegador con una hoja simulada en memoria
 * y datos de ejemplo. Los datos se reinician al recargar la página.
 * Generado por dev/construir-demo.js.
 */
(function () {
  'use strict';

  // ---------- SHA-256 / HMAC síncronos (las APIs de Apps Script son síncronas) ----------
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];

  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length;
    var conRelleno = new Uint8Array(((l + 9 + 63) >> 6) << 6);
    conRelleno.set(bytes);
    conRelleno[l] = 0x80;
    var bits = l * 8;
    var dv = new DataView(conRelleno.buffer);
    dv.setUint32(conRelleno.length - 4, bits >>> 0);
    dv.setUint32(conRelleno.length - 8, Math.floor(bits / 4294967296));
    var W = new Uint32Array(64);
    for (var off = 0; off < conRelleno.length; off += 64) {
      for (var i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var a0 = W[i - 15], a1 = W[i - 2];
        var s0 = ((a0 >>> 7) | (a0 << 25)) ^ ((a0 >>> 18) | (a0 << 14)) ^ (a0 >>> 3);
        var s1 = ((a1 >>> 17) | (a1 << 15)) ^ ((a1 >>> 19) | (a1 << 13)) ^ (a1 >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = new Uint8Array(32);
    var dvo = new DataView(out.buffer);
    for (i = 0; i < 8; i++) dvo.setUint32(i * 4, H[i]);
    return out;
  }

  var utf8 = function (s) { return new TextEncoder().encode(String(s)); };
  function hmac(clave, valor) {
    var k = utf8(clave);
    if (k.length > 64) k = sha256(k);
    var bloque = new Uint8Array(64); bloque.set(k);
    var ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (var i = 0; i < 64; i++) { ipad[i] = bloque[i] ^ 0x36; opad[i] = bloque[i] ^ 0x5c; }
    var v = utf8(valor);
    var interior = new Uint8Array(64 + v.length); interior.set(ipad); interior.set(v, 64);
    var hi = sha256(interior);
    var exterior = new Uint8Array(96); exterior.set(opad); exterior.set(hi, 64);
    return sha256(exterior);
  }
  var conSigno = function (u8) { return Array.prototype.map.call(u8, function (b) { return b > 127 ? b - 256 : b; }); };
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var x = Array.prototype.map.call(b, function (n) { return (n < 16 ? '0' : '') + n.toString(16); }).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }

  // ---------- hoja de cálculo en memoria ----------
  var formulas = [];
  function Rango(hoja, fila, col, nf, nc) {
    if (fila + nf - 1 > hoja.maxRows) throw new Error('Rango fuera de la hoja');
    this.hoja = hoja; this.fila = fila; this.col = col; this.nf = nf; this.nc = nc;
  }
  Rango.prototype.getValues = function () {
    var out = [];
    for (var r = 0; r < this.nf; r++) {
      var f = this.hoja.datos[this.fila - 1 + r] || [], vals = [];
      for (var c = 0; c < this.nc; c++) { var v = f[this.col - 1 + c]; vals.push(v === undefined ? '' : v); }
      out.push(vals);
    }
    return out;
  };
  Rango.prototype.setValues = function (valores) {
    for (var r = 0; r < this.nf; r++) {
      var idx = this.fila - 1 + r;
      while (this.hoja.datos.length <= idx) this.hoja.datos.push([]);
      for (var c = 0; c < this.nc; c++) {
        var v = valores[r][c];
        if (typeof v === 'string' && v.charAt(0) === "'") v = v.substring(1);
        else if (typeof v === 'string' && /^[=+]/.test(v)) { formulas.push(v); v = '#FORMULA'; }
        this.hoja.datos[idx][this.col - 1 + c] = v;
      }
    }
    return this;
  };
  Rango.prototype.clearContent = function () {
    for (var r = 0; r < this.nf; r++) {
      var f = this.hoja.datos[this.fila - 1 + r];
      if (f) for (var c = 0; c < this.nc; c++) f[this.col - 1 + c] = '';
    }
    return this;
  };
  Rango.prototype.setNumberFormat = function () { return this; };
  Rango.prototype.setFontWeight = function () { return this; };

  function Hoja() { this.datos = []; this.maxRows = 1000; }
  Hoja.prototype.getLastRow = function () {
    for (var i = this.datos.length - 1; i >= 0; i--) {
      if ((this.datos[i] || []).some(function (v) { return v !== '' && v !== undefined; })) return i + 1;
    }
    return 0;
  };
  Hoja.prototype.getMaxRows = function () { return this.maxRows; };
  Hoja.prototype.insertRowsAfter = function (_d, n) { this.maxRows += n; };
  Hoja.prototype.getRange = function (f, c, nf, nc) { return new Rango(this, f, c, nf || 1, nc || 1); };
  Hoja.prototype.deleteRow = function (f) { this.datos.splice(f - 1, 1); this.maxRows -= 1; };
  Hoja.prototype.deleteRows = function (f, n) { this.datos.splice(f - 1, n); this.maxRows -= n; };
  Hoja.prototype.setFrozenRows = function () {};

  var hojas = {};
  var libro = {
    getSheetByName: function (n) { return hojas[n] || null; },
    insertSheet: function (n) { hojas[n] = new Hoja(); return hojas[n]; }
  };

  // ---------- servicios de Apps Script simulados ----------
  var cache = {};
  var propiedades = {};
  var correos = [];
  var oyentesCorreo = [];

  var SpreadsheetApp = { getActiveSpreadsheet: function () { return libro; }, flush: function () {} };
  var Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    getUuid: uuid,
    computeDigest: function (_a, valor) { return conSigno(sha256(utf8(valor))); },
    computeHmacSha256Signature: function (valor, clave) { return conSigno(hmac(clave, valor)); },
    formatDate: function (fecha, zona) {
      var p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(fecha).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
    },
    sleep: function () {}
  };
  var CacheService = {
    getScriptCache: function () {
      return {
        get: function (k) { var e = cache[k]; return e && e.expira > Date.now() ? e.v : null; },
        put: function (k, v, s) { cache[k] = { v: String(v), expira: Date.now() + Math.min(s || 600, 21600) * 1000 }; },
        remove: function (k) { delete cache[k]; }
      };
    }
  };
  var PropertiesService = {
    getScriptProperties: function () {
      return {
        getProperty: function (k) { return k in propiedades ? propiedades[k] : null; },
        setProperty: function (k, v) { propiedades[k] = String(v); }
      };
    }
  };
  var LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  var MailApp = {
    sendEmail: function (m) {
      correos.push({ para: m.to, asunto: m.subject, html: m.htmlBody, fecha: new Date() });
      oyentesCorreo.forEach(function (f) { try { f(); } catch (e) { /* nada */ } });
    }
  };
  var ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: function (s) { return { c: s, setMimeType: function () { return this; }, getContent: function () { return this.c; } }; }
  };
  var Logger = { log: function () {} };
  var Session = { getScriptTimeZone: function () { return 'Europe/Madrid'; } };

  // ---------- backend real (backend/*.gs), insertado al construir la demo ----------
  /*__BACKEND__*/

  // ---------- datos de demostración ----------
  var PW = '__PW_DEMO__';
  function llamar(accion, datos, token) {
    return JSON.parse(doPost({ postData: { contents: JSON.stringify({ accion: accion, datos: datos, token: token }) } }).getContent());
  }
  function exigir(r) { if (!r.ok) throw new Error(JSON.stringify(r)); return r.datos; }
  function tokenDe(email) {
    for (var i = correos.length - 1; i >= 0; i--) {
      if (correos[i].para === email) {
        var m = /#\/restablecer\?token=([0-9a-f]{64})/.exec(correos[i].html);
        if (m) return m[1];
      }
    }
    return null;
  }
  function f2(n) { return (n < 10 ? '0' : '') + n; }
  function fecha(d) { return d.getFullYear() + '-' + f2(d.getMonth() + 1) + '-' + f2(d.getDate()); }

  SETUP.NOMBRE_CENTRO = 'Centro de Salud Demo';
  SETUP.URL_WEB = location.href.split('#')[0];
  SETUP.EMAIL_SA = 'sa@demo.es';
  SETUP.NOMBRE_SA = 'Desarrollador';
  SETUP.CATEGORIA_SA = 'Medicina';
  instalar();
  exigir(llamar('auth.restablecer', { token: tokenDe('sa@demo.es'), password: PW }));
  var tsa = exigir(llamar('auth.login', { identificador: 'sa@demo.es', password: PW })).token;

  var cfgFila = tabla_('Config').buscar('clave', 'CENTROS');
  cfgFila.valor = 'Centro de Salud Norte,Centro de Salud Sur';
  tabla_('Config').actualizar(cfgFila);
  var N = 'Centro de Salud Norte', S = 'Centro de Salud Sur';
  var PERSONAL = [
    ['admin@demo.es', 'Ana', 'Admin Ruiz', 'Enfermería', 'admin', '28123456', N, 'eap'],
    ['medico1@demo.es', 'Luis', 'García Pérez', 'Medicina', 'usuario', '280811111', N, 'eap'],
    ['medico2@demo.es', 'Marta', 'López Sanz', 'Medicina', 'usuario', '280822222', S, 'eap'],
    ['medico3@demo.es', 'Jorge', 'Martín Gil', 'Medicina', 'usuario', '', '', 'ac'],
    ['medico4@demo.es', 'Elena', 'Castro Ruiz', 'Medicina', 'usuario', '280844444', '', 'ac'],
    ['medico5@demo.es', 'Antonio', 'Pardo Mira', 'Medicina', 'usuario', '280855555', N, 'eap'],
    ['medico6@demo.es', 'Beatriz', 'Soler Amat', 'Medicina', 'usuario', '280877777', S, 'eap'],
    ['mir1@demo.es', 'Sergio', 'Vidal Soler', 'Medicina', 'usuario', '280866666', N, 'residente'],
    ['enfermera1@demo.es', 'Lucía', 'Romero Vega', 'Enfermería', 'usuario', '28555555', N, 'eap'],
    ['enfermero2@demo.es', 'Pablo', 'Navarro Cruz', 'Enfermería', 'usuario', '', S, 'eap'],
    ['enfermera3@demo.es', 'Carmen', 'Ibáñez Sala', 'Enfermería', 'usuario', '28777777', '', 'ac'],
    ['celador1@demo.es', 'Rosa', 'Díaz Moreno', 'Celador', 'usuario', '', '', 'ac'],
    ['tes1@demo.es', 'Iván', 'Serrano Ortiz', 'TES', 'usuario', '', '', 'ac']
  ];
  var ids = {};
  PERSONAL.forEach(function (p) {
    var u = exigir(llamar('usuarios.crear', { email: p[0], nombre: p[1], apellidos: p[2], categoria: p[3], rol: p[4], colegiado: p[5], centro: p[6], tipoPersonal: p[7] }, tsa));
    ids[p[0]] = u.id;
    exigir(llamar('auth.restablecer', { token: tokenDe(p[0]), password: PW }));
  });

  var hoy = new Date();
  var anio = hoy.getFullYear(), mes = hoy.getMonth();
  exigir(llamar('limites.guardar', { userId: ids['medico1@demo.es'], anio: String(anio + 1), horasMax: 600, nota: 'Ampliación solicitada en noviembre' }, tsa));
  exigir(llamar('limites.guardar', { userId: ids['medico5@demo.es'], anio: String(anio), exento: true, nota: 'Exención por edad' }, tsa));
  exigir(llamar('limites.guardar', { userId: ids['medico5@demo.es'], anio: String(anio + 1), exento: true, nota: 'Exención por edad' }, tsa));
  var p1 = exigir(llamar('periodos.guardar', { nombre: 'Cuadrante definitivo', desde: fecha(new Date(anio, mes, 1)), hasta: fecha(new Date(anio, mes + 2, 0)) }, tsa));
  exigir(llamar('periodos.autocompletar', { id: p1.id, categorias: ['Medicina', 'Enfermería', 'Celador', 'TES'] }, tsa));
  exigir(llamar('periodos.publicar', { id: p1.id }, tsa));
  var p2 = exigir(llamar('periodos.guardar', { nombre: 'Propuesta febrero–junio', desde: fecha(new Date(anio, mes + 2, 1)), hasta: fecha(new Date(anio, mes + 4, 0)),
    fechaLimite: fecha(new Date(anio, mes + 1, 15)) }, tsa));
  exigir(llamar('periodos.autocompletar', { id: p2.id, categorias: ['Medicina', 'Enfermería'] }, tsa));

  // Ejemplos: permuta pendiente, permuta pendiente de supervisión, incidencia y guardia de residente
  var ahora = Utilities.formatDate(new Date(), 'Europe/Madrid');
  var finP1 = fecha(new Date(anio, mes + 2, 0));
  function sesion(email) { return exigir(llamar('auth.login', { identificador: email, password: PW })).token; }
  function futuras(email, t) {
    return exigir(llamar('guardias.listar', { desde: fecha(hoy), hasta: finP1 }, t)).filter(function (g) { return g.inicio > ahora && !g.provisional; });
  }
  function proponer(de, a, aceptar) {
    var td = sesion(de);
    var mias = futuras(de, td);
    var suyas = exigir(llamar('companeros.guardias', { userId: ids[a] }, td));
    for (var i = 0; i < mias.length; i++) {
      for (var j = 0; j < suyas.length; j++) {
        if (suyas[j].fecha > finP1) continue;
        var r = llamar('cambios.crear', { tipo: 'intercambio', guardiaOrigenId: mias[i].id, destinatarioId: ids[a], guardiaDestinoId: suyas[j].id, motivo: 'Asuntos familiares' }, td);
        if (r.ok && !(r.datos.avisos || []).length) {
          if (aceptar) exigir(llamar('cambios.responder', { id: r.datos.id, aceptar: true }, sesion(a)));
          return;
        }
        if (r.ok) llamar('cambios.cancelar', { id: r.datos.id }, td);
      }
    }
  }
  try {
    proponer('medico2@demo.es', 'medico1@demo.es', false);
    proponer('enfermero2@demo.es', 'enfermera1@demo.es', true);
    var tl = sesion('enfermera1@demo.es');
    var gl = futuras('enfermera1@demo.es', tl).filter(function (g) { return !g.cambioPendiente; });
    if (gl.length > 1) exigir(llamar('incidencias.crear', { guardiaId: gl[1].id, causa: 'it', detalle: '' }, tl));
    var gm = exigir(llamar('guardias.listar', { desde: fecha(new Date(anio, mes, hoy.getDate() + 3)), hasta: finP1, categoria: 'Medicina' }, tsa))
      .filter(function (g) { return g.inicio > ahora; });
    for (var k = 0; k < gm.length; k += 6) llamar('guardias.crear', { userId: ids['mir1@demo.es'], fecha: gm[k].fecha, tipoId: gm[k].tipoId }, tsa);
  } catch (e) { console.warn('Demo: no se pudieron crear todos los ejemplos', e); }
  llamar('auth.logout', {}, tsa);
  correos.length = 0;
  try { localStorage.removeItem('gg_token'); localStorage.removeItem('gg_usuario'); localStorage.removeItem('gg_cache'); } catch (e) { /* nada */ }

  // ---------- punto de entrada usado por web/js/api.js ----------
  window.ggBackendDemo = function (cuerpo) {
    return new Promise(function (ok) {
      setTimeout(function () { ok(doPost({ postData: { contents: cuerpo } }).getContent()); }, 120 + Math.random() * 180);
    });
  };

  // ---------- panel de demostración (usuarios y bandeja de correo) ----------
  var USUARIOS_PANEL = [
    ['admin@demo.es', 'Administración / supervisión (Enfermería)'], ['sa@demo.es', 'Superadministrador (no hace guardias)'],
    ['medico1@demo.es', 'Médico EAP · ampliación 600 h · colegiado 280811111'], ['medico2@demo.es', 'Médica EAP'],
    ['medico3@demo.es', 'Médico con contrato de AC'], ['mir1@demo.es', 'Residente MIR'],
    ['enfermera1@demo.es', 'Enfermera EAP · tiene una incidencia'], ['enfermero2@demo.es', 'Enfermero EAP']
  ];

  function el(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'onclick') e.addEventListener('click', attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.append(h); });
    return e;
  }

  function entrarComo(email) {
    var abrir = function () {
      var id = document.querySelector('input[autocomplete="username"]');
      var pw = document.querySelector('input[autocomplete="current-password"]');
      if (!id || !pw) return false;
      id.value = email; pw.value = 'demo-guardias-2026';
      id.closest('form').requestSubmit();
      return true;
    };
    var salir = document.querySelector('button[aria-label="Cerrar sesión"]');
    if (salir) {
      salir.click();
      var n = 0, t = setInterval(function () { if (abrir() || ++n > 40) clearInterval(t); }, 100);
    } else if (!abrir()) {
      location.hash = '#/login';
      var m = 0, t2 = setInterval(function () { if (abrir() || ++m > 40) clearInterval(t2); }, 100);
    }
    panel.hidden = true;
  }

  /** Espera a que exista un elemento (la aplicación se pinta de forma asíncrona). */
  function cuandoExista(selector, fn, intentos) {
    intentos = intentos === undefined ? 80 : intentos;
    var el = document.querySelector(selector);
    if (el) { fn(el); return; }
    if (intentos > 0) setTimeout(function () { cuandoExista(selector, fn, intentos - 1); }, 100);
  }

  /** Abre la importación como administración y carga un PDF de ejemplo incluido en la demo. */
  function probarPdf(archivo) {
    panel.hidden = true;
    var cargar = function () {
      location.hash = '#/importar';
      cuandoExista('#archivo-pdf', function (entrada) {
        fetch('ejemplos/' + archivo).then(function (r) { return r.blob(); }).then(function (blob) {
          var dt = new DataTransfer();
          dt.items.add(new File([blob], archivo, { type: 'application/pdf' }));
          entrada.files = dt.files;
          entrada.dispatchEvent(new Event('change'));
        });
      });
    };
    var usuario = null;
    try { usuario = JSON.parse(localStorage.getItem('gg_usuario') || 'null'); } catch (e) { /* nada */ }
    if (usuario && (usuario.rol === 'admin' || usuario.rol === 'sa')) cargar();
    else {
      entrarComo('admin@demo.es');
      cuandoExista('.fc-view-harness', cargar);
    }
  }

  var panel, contadorCorreo, listaCorreo;
  function pintarCorreos() {
    contadorCorreo.textContent = correos.length ? String(correos.length) : '';
    contadorCorreo.hidden = !correos.length;
    listaCorreo.replaceChildren();
    if (!correos.length) { listaCorreo.append(el('p', { class: 'demo-vacio', text: 'Aún no se ha enviado ningún correo.' })); return; }
    correos.slice().reverse().forEach(function (c) {
      var m = /#\/restablecer\?token=[0-9a-f]{64}(&amp;nuevo=1)?/.exec(c.html);
      var otro = /href="[^"]*(#\/[a-z]+)"/.exec(c.html);
      var destino = m ? m[0].replace('&amp;', '&') : (otro ? otro[1] : null);
      listaCorreo.append(el('div', { class: 'demo-correo' }, [
        el('strong', { text: c.asunto.replace(/^\[[^\]]+\]\s*/, '') }),
        el('small', { text: 'Para: ' + c.para }),
        destino ? el('button', { type: 'button', class: 'boton boton-secundario boton-pequeno', text: m ? 'Abrir enlace del correo' : 'Abrir', onclick: function () { panel.hidden = true; location.hash = destino; } }) : null
      ]));
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    listaCorreo = el('div', { class: 'demo-lista' });
    panel = el('div', { class: 'demo-panel', role: 'dialog', 'aria-label': 'Panel de demostración' }, [
      el('h2', { text: 'Modo demostración' }),
      el('p', { text: 'Todo funciona en tu navegador con datos de ejemplo. Al recargar se reinicia. Contraseña de todos: demo-guardias-2026' }),
      el('h3', { text: 'Entrar como…' }),
      el('div', { class: 'demo-usuarios' }, USUARIOS_PANEL.map(function (u) {
        return el('button', { type: 'button', class: 'demo-usuario', onclick: function () { entrarComo(u[0]); } }, [
          el('strong', { text: u[0] }), el('small', { text: u[1] })]);
      })),
      el('h3', { text: 'Importar un cuadrante en PDF' }),
      el('p', { text: 'Se lee en el navegador, sin ninguna API. Prueba uno de estos ejemplos (abril de 2027):' }),
      el('div', { class: 'demo-usuarios' }, [
        ['cuadrante-lista-2027-04.pdf', 'Listado por días'],
        ['cuadrante-matriz-2027-04.pdf', 'Tabla persona × día'],
        ['cuadrante-calendario-2027-04.pdf', 'Calendario mensual']
      ].map(function (e) {
        return el('button', { type: 'button', class: 'demo-usuario', onclick: function () { probarPdf(e[0]); } }, [
          el('strong', { text: e[1] }), el('small', { text: e[0] })]);
      })),
      el('h3', { text: 'Correos enviados' }),
      listaCorreo
    ]);
    panel.hidden = true;
    contadorCorreo = el('span', { class: 'insignia' });
    var boton = el('button', { type: 'button', class: 'demo-boton', 'aria-expanded': 'false', onclick: function () {
      panel.hidden = !panel.hidden; boton.setAttribute('aria-expanded', String(!panel.hidden)); pintarCorreos();
    } }, [document.createTextNode('Demo'), contadorCorreo]);
    document.body.append(panel, boton);
    oyentesCorreo.push(pintarCorreos);
    pintarCorreos();
  });
})();
