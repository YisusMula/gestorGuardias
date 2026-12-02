'use strict';
/** Regresiones de los hallazgos de la revisión de seguridad. */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, PW_A, MIN } = require('./_helpers');

describe('revisión de seguridad', () => {
  test('cambiar el correo invalida los enlaces de recuperación pendientes', () => {
    const env = crear();
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const tokenViejo = env.tokenCorreo('medico1@demo.es');
    const u = env.usuarios['medico1@demo.es'];
    env.ok('sa@demo.es', 'usuarios.actualizar', { ...u, email: 'nuevo@demo.es' });
    esError(env.llamar('auth.restablecer', { token: tokenViejo, password: PW_A }), 'ENLACE');
  });

  test('desactivar y reactivar no revive enlaces antiguos', () => {
    const env = crear();
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const token = env.tokenCorreo('medico1@demo.es');
    const u = env.usuarios['medico1@demo.es'];
    env.ok('sa@demo.es', 'usuarios.actualizar', { ...u, activo: false });
    env.ok('sa@demo.es', 'usuarios.actualizar', { ...u, activo: true });
    esError(env.llamar('auth.restablecer', { token, password: PW_A }), 'ENLACE');
  });

  test('omitir el rol al actualizar no degrada a un administrador', () => {
    const env = crear();
    const a = env.usuarios['admin@demo.es'];
    const datos = { ...a };
    delete datos.rol;
    const r = env.ok('sa@demo.es', 'usuarios.actualizar', datos);
    assert.equal(r.rol, 'admin');
  });

  test('"activo" solo acepta booleanos', () => {
    const env = crear();
    const u = env.usuarios['medico1@demo.es'];
    esError(env.as('sa@demo.es', 'usuarios.actualizar', { ...u, activo: 'si' }), 'DATOS');
    assert.equal(env.filas('Usuarios').find((x) => x.id === u.id).activo, '1');
  });

  test('una persona de administración no puede aprobar un cambio en el que participa', () => {
    const env = crear();
    env.permitirCesiones();
    // admin (Enfermería) propone a enfermera1
    const g = env.guardia('admin@demo.es', '2026-06-20');
    const c = env.ok('admin@demo.es', 'cambios.crear', { tipo: 'cesion', guardiaOrigenId: g.id, destinatarioId: env.id('enfermera1@demo.es') });
    env.ok('enfermera1@demo.es', 'cambios.responder', { id: c.id, aceptar: true });
    esError(env.as('admin@demo.es', 'cambios.resolver', { id: c.id, aprobar: true }), 'PERMISO');
    const r = env.ok('sa@demo.es', 'cambios.resolver', { id: c.id, aprobar: true });
    assert.equal(r.estado, 'aprobado');
  });

  test('alternar correo y colegiado no permite más de 5 intentos por cuenta', () => {
    const env = crear();
    for (let i = 0; i < 3; i++) esError(env.llamar('auth.login', { identificador: 'medico1@demo.es', password: PW_A }), 'CREDENCIALES');
    for (let i = 0; i < 2; i++) esError(env.llamar('auth.login', { identificador: '280811111', password: PW_A }), 'CREDENCIALES');
    esError(env.llamar('auth.login', { identificador: 'medico1@demo.es', password: env.pw }), 'BLOQUEADO');
    esError(env.llamar('auth.login', { identificador: '280811111', password: env.pw }), 'BLOQUEADO');
    env.avanzar(16 * MIN);
    env.loginOk('280811111');
  });

  test('los fallos con identificadores inexistentes no llenan la auditoría', () => {
    const env = crear();
    const antes = env.filas('Auditoria').length;
    for (let i = 0; i < 60; i++) env.llamar('auth.login', { identificador: `x${i}@nadie.es`, password: PW_A });
    assert.equal(env.filas('Auditoria').length, antes);
  });

  test('inundación de peticiones anónimas: se frena sin afectar a usuarios con sesión', () => {
    const env = crear();
    let ocupado = 0;
    for (let i = 0; i < 130; i++) {
      const r = env.llamar('auth.solicitarRecuperacion', { identificador: `x${i}@nadie.es` });
      if (!r.ok && r.error.codigo === 'OCUPADO') ocupado++;
    }
    assert.ok(ocupado > 0);
    env.ok('medico1@demo.es', 'auth.yo', {});
    env.avanzar(2 * MIN);
    assert.equal(env.llamar('auth.solicitarRecuperacion', { identificador: 'y@nadie.es' }).ok, true);
  });

  test('un apóstrofo de escape conservado por Sheets se elimina al leer', () => {
    const env = crear();
    const g = env.guardia('medico1@demo.es', '2026-06-20', null, { notas: '=SUMA(1)' });
    // Simula que la hoja real guardó el apóstrofo literalmente
    const hoja = env.libro.getSheetByName('Guardias');
    const fila = hoja.datos.findIndex((f) => f[0] === g.id);
    hoja.datos[fila][6] = "'=SUMA(1)";
    const lista = env.ok('sa@demo.es', 'guardias.listar', { desde: '2026-06-20', hasta: '2026-06-20' });
    assert.equal(lista.find((x) => x.id === g.id).notas, '=SUMA(1)');
    assert.deepEqual(env.libro.formulas, []);
  });
});
