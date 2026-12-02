'use strict';
/** Utilidades compartidas por las pruebas del backend (no contiene pruebas). */
const assert = require('node:assert/strict');
const { crearEntornoDemo } = require('../dev/semilla');
const { tokenDeCorreo } = require('../dev/gas-mock');

const MIN = 60 * 1000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const INICIO = Date.parse('2026-06-01T10:00:00Z'); // 12:00 hora de Madrid

const PW_A = 'a'.repeat(64);
const PW_B = 'b'.repeat(64);
const PW_C = 'c'.repeat(64);

/** Entorno demo con reloj controlable, sin guardias, y que falla ante cualquier error INTERNO. */
function crear(opts = {}) {
  const reloj = { t: INICIO };
  const env = crearEntornoDemo(Object.assign({ reloj: () => reloj.t, conGuardias: false }, opts));
  env.reloj = reloj;
  env.avanzar = (ms) => { reloj.t += ms; };
  env.respuestas = [];
  const comprobar = (r) => {
    env.respuestas.push(r);
    if (r && r.ok === false) {
      assert.notEqual(r.error.codigo, 'INTERNO', 'Error INTERNO inesperado: ' + JSON.stringify(r));
      assert.ok(!/node:internal|\.gs:\d+|\bat\s+\S+\s*\(|stack/i.test(JSON.stringify(r)), 'La respuesta filtra una traza: ' + JSON.stringify(r));
    }
    return r;
  };
  const llamar0 = env.llamar.bind(env);
  const bruto0 = env.bruto.bind(env);
  env.llamar = (a, d, t) => comprobar(llamar0(a, d, t));
  env.bruto = (c) => comprobar(bruto0(c));
  env.tok = (email) => env.tokens[email];
  env.id = (email) => env.usuarios[email].id;
  env.as = (email, accion, datos) => env.llamar(accion, datos, env.tokens[email]);
  env.ok = (email, accion, datos) => {
    const r = env.as(email, accion, datos);
    assert.equal(r.ok, true, `${accion} como ${email} falló: ${JSON.stringify(r)}`);
    return r.datos;
  };
  env.loginOk = (ident, pw) => {
    const r = env.llamar('auth.login', { identificador: ident, password: pw || env.pw });
    assert.equal(r.ok, true, 'login falló: ' + JSON.stringify(r));
    return r.datos.token;
  };
  /** Tipo de guardia que corresponde a una fecha: festivo (sábado, domingo o festivo) o laborable. */
  env.esFestivo = (fecha) => {
    const d = new Date(fecha + 'T00:00:00Z').getUTCDay();
    return d === 0 || d === 6 || env.filas('Festivos').some((f) => f.fecha === fecha);
  };
  env.tipoPara = (fecha) => env.tipo(env.esFestivo(fecha) ? 'Festivo 24 h' : 'Laborable 17 h');
  /** Crea una guardia como sa. Si no se indica el tipo, se usa el que corresponde a la fecha. */
  env.guardia = (email, fecha, tipo, extra) => {
    const t = tipo ? env.tipo(tipo) : env.tipoPara(fecha);
    return env.ok('sa@demo.es', 'guardias.crear', Object.assign({ userId: env.id(email), fecha, tipoId: t.id }, extra || {}));
  };
  /** Fija una clave de la pestaña Config. */
  env.config = (clave, valor) => {
    env.contexto.reiniciarCachePeticion_();
    const cfg = env.contexto.tabla_('Config');
    const f = cfg.buscar('clave', clave);
    if (f) { f.valor = String(valor); cfg.actualizar(f); } else cfg.insertar({ clave, valor: String(valor) });
    env.contexto.reiniciarCachePeticion_();
  };
  env.permitirCesiones = () => env.config('PERMITIR_CESIONES', 'si');
  env.guardiaFila = (id) => env.filas('Guardias').find((g) => g.id === id);
  env.cambioFila = (id) => env.filas('Cambios').find((c) => c.id === id);
  env.ultimoCorreo = (para) => [...env.correos].reverse().find((m) => m.to === para);
  env.tokenCorreo = (para) => tokenDeCorreo(env.ultimoCorreo(para));
  return env;
}

/** Comprueba que la respuesta es un error con el código indicado. */
function esError(r, codigo) {
  assert.equal(r.ok, false, 'Se esperaba un error ' + codigo + ' y la respuesta fue: ' + JSON.stringify(r));
  assert.equal(r.error.codigo, codigo, JSON.stringify(r));
  return r;
}

module.exports = { crear, esError, MIN, HORA, DIA, INICIO, PW_A, PW_B, PW_C, tokenDeCorreo };
