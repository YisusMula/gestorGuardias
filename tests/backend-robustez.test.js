'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError } = require('./_helpers');

describe('robustez de la API', () => {
  const env = crear();
  const sinTraza = (r) => {
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.deepEqual(Object.keys(r), ['ok', 'error']);
    assert.deepEqual(Object.keys(r.error).sort(), ['codigo', 'mensaje']);
    assert.notEqual(r.error.codigo, 'INTERNO');
    assert.ok(!/stack|node:internal|\.gs|\bat\s+\S+\s*\(/i.test(JSON.stringify(r)));
  };

  test('cuerpos no JSON o de forma inválida', () => {
    for (const c of ['', '{', 'nope', 'null', '[]', '"texto"', '123', 'true', '{}', '{"accion":5}', '{"accion":null}', '{"accion":["auth.login"]}', '{"accion":{"a":1}}']) {
      const r = env.bruto(c);
      sinTraza(r);
      assert.equal(r.error.codigo, 'PETICION', c);
    }
  });

  test('doPost sin cuerpo ni postData', () => {
    for (const e of [undefined, null, {}, { postData: {} }, { postData: { contents: null } }]) {
      const r = JSON.parse(env.contexto.doPost(e).getContent());
      sinTraza(r);
    }
  });

  test('acciones desconocidas y nombres del prototipo', () => {
    for (const a of ['', 'no.existe', 'AUTH.LOGIN', ' auth.login', '__proto__', 'constructor', 'hasOwnProperty', 'toString', 'valueOf', 'prototype', 'guardias.crear ', 'auth.login\u0000']) {
      const r = env.llamar(a, {}, env.tok('sa@demo.es'));
      sinTraza(r);
      assert.equal(r.error.codigo, 'PETICION', a);
    }
  });

  test('datos como array, null, cadena o número', () => {
    for (const d of [[], [1, 2], null, 'x', 5, true]) {
      const r = env.bruto(JSON.stringify({ accion: 'auth.login', datos: d }));
      sinTraza(r);
      assert.equal(r.error.codigo, 'PETICION');
    }
  });

  test('datos ausentes en una acción pública se trata como objeto vacío', () => {
    const r = env.bruto(JSON.stringify({ accion: 'auth.login' }));
    sinTraza(r);
    assert.equal(r.error.codigo, 'DATOS');
    assert.equal(env.bruto(JSON.stringify({ accion: 'config.publica' })).ok, true);
  });

  test('cuerpo demasiado grande', () => {
    const grande = JSON.stringify({ accion: 'auth.login', datos: { identificador: 'a'.repeat(25000), password: 'x' } });
    sinTraza(env.bruto(grande));
    assert.equal(env.bruto(grande).error.codigo, 'PETICION');
    // justo en el límite sigue siendo procesable
    const base = JSON.stringify({ accion: 'config.publica', datos: { x: '' } });
    const relleno = 20000 - base.length;
    assert.equal(env.bruto(JSON.stringify({ accion: 'config.publica', datos: { x: 'a'.repeat(relleno) } })).ok, true);
    assert.equal(env.bruto(JSON.stringify({ accion: 'config.publica', datos: { x: 'a'.repeat(relleno + 1) } })).ok, false);
  });

  test('claves __proto__ / constructor en datos no rompen ni contaminan', () => {
    const r = env.bruto('{"accion":"auth.login","datos":{"__proto__":{"admin":true},"constructor":{"prototype":{"x":1}},"identificador":"medico1@demo.es","password":"' + 'a'.repeat(64) + '"}}');
    esError(r, 'CREDENCIALES');
    assert.equal({}.admin, undefined);
    assert.equal(require('node:vm').runInContext('({}).admin', env.contexto), undefined);
  });

  test('tipos incorrectos en campos de acciones con permisos de sa no producen INTERNO', () => {
    const basura = [{}, { id: 1 }, { id: {} }, { id: [] }, { id: null }, { id: '__proto__' }, { userId: [] }, { userId: {} }, { fecha: {} },
      { desde: [], hasta: {} }, { email: 5 }, { email: {} }, { nombre: {}, email: 'a@b.es' }, { categoria: [] }, { identificador: {}, password: {} },
      { token: {}, password: [] }, { tipo: {} }, { tipo: 'cesion', guardiaOrigenId: {} }, { notas: [] }, { notas: {} }, { aceptar: {}, id: 'x' },
      { colegiado: {} }, { rol: {} }, { rol: '__proto__' }, { categorias: 'x' }, { duracionHoras: {} }, { horaInicio: [] }, { color: [] }, { actual: {}, nueva: [] },
      { desde: '2026-01-01', hasta: '2026-01-02', userId: {}, categoria: {} }, { userId: '__proto__' }, { comentario: {}, id: 'x' }];
    const excluidas = ['auth.logout'];
    const rutas = Object.keys(env.contexto.rutas_()).filter((a) => !excluidas.includes(a));
    for (const a of rutas) {
      for (const d of basura) {
        const r = env.as('sa@demo.es', a, d);
        if (!r.ok) sinTraza(r);
      }
    }
    // el entorno sigue funcionando y el sa sigue autenticado
    assert.equal(env.as('sa@demo.es', 'auth.yo', {}).ok, true);
  });

  test('tokens con tipos incorrectos no producen INTERNO', () => {
    for (const t of [{}, [], 5, true, null]) sinTraza(env.bruto(JSON.stringify({ accion: 'auth.yo', token: t })));
  });

  test('las respuestas siempre son JSON serializable con ok booleano', () => {
    const r = env.llamar('guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30' }, env.tok('medico1@demo.es'));
    assert.equal(typeof r.ok, 'boolean');
    assert.ok(Array.isArray(r.datos));
  });
});
