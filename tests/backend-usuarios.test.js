'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, PW_B, tokenDeCorreo } = require('./_helpers');

const ADM = 'admin@demo.es', SA = 'sa@demo.es', M1 = 'medico1@demo.es';

const alta = (extra) => Object.assign({ email: 'nuevo@demo.es', nombre: 'Nuevo', apellidos: 'Apellido', categoria: 'Medicina' }, extra || {});
const edicion = (env, email, extra) => {
  const u = env.filas('Usuarios').find((x) => x.email === email);
  return Object.assign({ id: u.id, email: u.email, colegiado: u.colegiado, nombre: u.nombre, apellidos: u.apellidos, categoria: u.categoria, rol: u.rol, activo: u.activo === '1' }, extra || {});
};

describe('usuarios: alta', () => {
  test('admin crea un usuario; se envía la invitación y la respuesta usa lista blanca', () => {
    const env = crear();
    env.correos.length = 0;
    const u = env.ok(ADM, 'usuarios.crear', alta({ colegiado: '1234-ab' }));
    assert.deepEqual(Object.keys(u).sort(), ['activo', 'apellidos', 'categoria', 'centro', 'colegiado', 'correoEnviado', 'email', 'id', 'nombre', 'pendienteActivar', 'rol', 'tipoPersonal', 'ultimoAcceso']);
    assert.equal(u.rol, 'usuario');
    assert.equal(u.colegiado, '1234AB');
    assert.equal(u.pendienteActivar, true);
    assert.equal(u.activo, true);
    assert.equal(env.correos.length, 1);
    assert.equal(env.correos[0].to, 'nuevo@demo.es');
    assert.match(env.correos[0].subject, /Activa tu cuenta/);
    assert.ok(tokenDeCorreo(env.correos[0]));
    assert.match(env.correos[0].htmlBody, /nuevo=1/);
    assert.ok(env.filas('Auditoria').some((a) => a.accion === 'usuario_creado'));
    // activar y entrar
    env.llamar('auth.restablecer', { token: tokenDeCorreo(env.correos[0]), password: PW_B });
    assert.equal(env.llamar('auth.login', { identificador: '1234.ab', password: PW_B }).ok, true);
    assert.equal(env.ok(ADM, 'usuarios.listar', {}).find((x) => x.id === u.id).pendienteActivar, false);
  });

  test('el correo se normaliza a minúsculas', () => {
    const env = crear();
    assert.equal(env.ok(ADM, 'usuarios.crear', alta({ email: '  NUEVO@Demo.ES ' })).email, 'nuevo@demo.es');
  });

  test('admin no puede crear admin ni sa; sa sí', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.crear', alta({ rol: 'admin' })), 'PERMISO');
    esError(env.as(ADM, 'usuarios.crear', alta({ rol: 'sa' })), 'PERMISO');
    assert.equal(env.filas('Usuarios').some((u) => u.email === 'nuevo@demo.es'), false);
    assert.equal(env.ok(ADM, 'usuarios.crear', alta({ rol: 'usuario' })).rol, 'usuario');
    assert.equal(env.ok(SA, 'usuarios.crear', alta({ email: 'a2@demo.es', rol: 'admin' })).rol, 'admin');
    assert.equal(env.ok(SA, 'usuarios.crear', alta({ email: 's2@demo.es', rol: 'sa' })).rol, 'sa');
    esError(env.as(SA, 'usuarios.crear', alta({ email: 'r@demo.es', rol: 'root' })), 'DATOS');
  });

  test('duplicados de correo y colegiado (con formatos distintos)', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.crear', alta({ email: 'MEDICO1@demo.es' })), 'DUPLICADO');
    esError(env.as(ADM, 'usuarios.crear', alta({ colegiado: '280.811.111' })), 'DUPLICADO');
    esError(env.as(ADM, 'usuarios.crear', alta({ colegiado: ' 28-08-11111 ' })), 'DUPLICADO');
    assert.equal(env.ok(ADM, 'usuarios.crear', alta()).email, 'nuevo@demo.es');
    esError(env.as(ADM, 'usuarios.crear', alta()), 'DUPLICADO');
  });

  test('validación de campos', () => {
    const env = crear();
    for (const mala of [{ email: 'sin-arroba' }, { email: 'a@b' }, { email: 'a b@c.es' }, { email: '' }, { email: undefined }, { email: 'a@b.es,c@d.es' },
      { nombre: '' }, { nombre: 'x'.repeat(61) }, { apellidos: 'x'.repeat(101) }, { categoria: 'Inventada' }, { categoria: '' },
      { colegiado: 'ab' }, { colegiado: 'ab$cd' }, { colegiado: 'x'.repeat(21) }, { nombre: {} }, { nombre: [] }]) {
      esError(env.as(ADM, 'usuarios.crear', alta(mala)), 'DATOS');
    }
    assert.equal(env.filas('Usuarios').some((u) => u.email === 'nuevo@demo.es'), false);
  });

  test('un usuario no puede gestionar personal', () => {
    const env = crear();
    esError(env.as(M1, 'usuarios.crear', alta()), 'PERMISO');
    esError(env.as(M1, 'usuarios.listar', {}), 'PERMISO');
    esError(env.as(M1, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { nombre: 'X' })), 'PERMISO');
    esError(env.as(M1, 'usuarios.reenviarInvitacion', { id: env.id('medico2@demo.es') }), 'PERMISO');
  });

  test('si falla el correo la cuenta se crea igualmente', () => {
    const env = crear();
    env.contexto.MailApp.sendEmail = () => { throw new Error('cuota'); };
    assert.equal(env.as(ADM, 'usuarios.crear', alta()).ok, true);
  });
});

describe('usuarios: listado', () => {
  test('usuarios.listar no incluye hash, sal ni tokens', () => {
    const env = crear();
    const r = env.ok(ADM, 'usuarios.listar', {});
    assert.equal(r.length, env.filas('Usuarios').length);
    assert.ok(r.length >= 13);
    const txt = JSON.stringify(r);
    assert.ok(!/pass|tokenHash|Hash|Salt/i.test(txt));
    for (const u of env.filas('Usuarios')) {
      assert.ok(!txt.includes(u.passHash) && !txt.includes(u.passSalt));
    }
  });
});

describe('usuarios: edición', () => {
  test('admin edita a un usuario: cambia nombre, categoría y colegiado', () => {
    const env = crear();
    const r = env.ok(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { nombre: 'Marta B', colegiado: '99.88.77' }));
    assert.equal(r.nombre, 'Marta B');
    assert.equal(r.colegiado, '998877');
    assert.equal(env.llamar('auth.login', { identificador: '998877', password: env.pw }).ok, true);
  });

  test('admin no puede editar cuentas admin ni sa, ni reenviar su invitación', () => {
    const env = crear();
    const a2 = env.ok(SA, 'usuarios.crear', alta({ email: 'admin2@demo.es', rol: 'admin' }));
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, 'admin2@demo.es', { nombre: 'Hack' })), 'PERMISO');
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, SA, { nombre: 'Hack' })), 'PERMISO');
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, ADM, { nombre: 'Hack' })), 'PERMISO');
    esError(env.as(ADM, 'usuarios.reenviarInvitacion', { id: a2.id }), 'PERMISO');
    esError(env.as(ADM, 'usuarios.reenviarInvitacion', { id: env.id(SA) }), 'PERMISO');
    assert.equal(env.filas('Usuarios').find((u) => u.email === 'admin2@demo.es').nombre, 'Nuevo');
  });

  test('admin no puede ascender a un usuario a admin', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { rol: 'admin' })), 'PERMISO');
    assert.equal(env.filas('Usuarios').find((u) => u.email === 'medico2@demo.es').rol, 'usuario');
  });

  test('sa puede ascender, degradar y editar admins', () => {
    const env = crear();
    assert.equal(env.ok(SA, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { rol: 'admin' })).rol, 'admin');
    assert.equal(env.ok(SA, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { rol: 'usuario' })).rol, 'usuario');
  });

  test('correo o colegiado duplicado al editar', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { email: M1 })), 'DUPLICADO');
    esError(env.as(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { colegiado: '280811111' })), 'DUPLICADO');
    // conservar los propios no es duplicado
    assert.equal(env.as(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', {})).ok, true);
  });

  test('no puedes cambiar tu propio rol ni desactivarte', () => {
    const env = crear();
    esError(env.as(SA, 'usuarios.actualizar', edicion(env, SA, { rol: 'admin' })), 'PERMISO');
    esError(env.as(SA, 'usuarios.actualizar', edicion(env, SA, { rol: 'usuario' })), 'PERMISO');
    esError(env.as(SA, 'usuarios.actualizar', edicion(env, SA, { activo: false })), 'PERMISO');
    assert.equal(env.filas('Usuarios').find((u) => u.email === SA).rol, 'sa');
    assert.equal(env.ok(SA, 'auth.yo', {}).rol, 'sa');
    // el resto de campos sí
    assert.equal(env.as(SA, 'usuarios.actualizar', edicion(env, SA, { nombre: 'Otro' })).ok, true);
  });

  test('el último superadministrador no puede degradarse (ni él mismo ni nadie)', () => {
    const env = crear();
    const roles = () => env.filas('Usuarios').filter((u) => u.rol === 'sa' && u.activo === '1').length;
    assert.equal(roles(), 1);
    esError(env.as(SA, 'usuarios.actualizar', edicion(env, SA, { rol: 'admin' })), 'PERMISO');
    assert.equal(roles(), 1);
    // con un segundo sa, uno puede degradar al otro, pero nunca quedarse sin ninguno
    env.ok(SA, 'usuarios.crear', alta({ email: 's2@demo.es', rol: 'sa' }));
    env.llamar('auth.restablecer', { token: env.tokenCorreo('s2@demo.es'), password: PW_B });
    const t2 = env.loginOk('s2@demo.es', PW_B);
    assert.equal(roles(), 2);
    const r = env.llamar('usuarios.actualizar', edicion(env, SA, { rol: 'admin' }), t2);
    assert.equal(r.ok, true);
    assert.equal(roles(), 1);
    esError(env.llamar('usuarios.actualizar', edicion(env, 's2@demo.es', { rol: 'admin' }), t2), 'PERMISO');
    assert.equal(roles(), 1);
  });

  test('desactivar a un usuario revoca todas sus sesiones y le impide entrar', () => {
    const env = crear();
    const t2 = env.loginOk(M1);
    assert.ok(env.filas('Sesiones').filter((s) => s.userId === env.id(M1)).length >= 2);
    const r = env.ok(ADM, 'usuarios.actualizar', edicion(env, M1, { activo: false }));
    assert.equal(r.activo, false);
    assert.equal(env.filas('Sesiones').filter((s) => s.userId === env.id(M1)).length, 0);
    esError(env.llamar('auth.yo', {}, env.tok(M1)), 'NO_AUTENTICADO');
    esError(env.llamar('auth.yo', {}, t2), 'NO_AUTENTICADO');
    const e = env.llamar('auth.login', { identificador: M1, password: env.pw });
    esError(e, 'CREDENCIALES');
    const desconocido = env.llamar('auth.login', { identificador: 'otro@x.es', password: env.pw });
    assert.deepEqual(e, desconocido);
    // al reactivar hay que volver a entrar: las sesiones antiguas no revivieron
    env.ok(ADM, 'usuarios.actualizar', edicion(env, M1, { activo: true }));
    esError(env.llamar('auth.yo', {}, t2), 'NO_AUTENTICADO');
    assert.equal(env.llamar('auth.login', { identificador: M1, password: env.pw }).ok, true);
  });

  test('cambiar el correo revoca las sesiones de esa persona', () => {
    const env = crear();
    env.ok(ADM, 'usuarios.actualizar', edicion(env, M1, { email: 'nuevo-m1@demo.es' }));
    esError(env.llamar('auth.yo', {}, env.tok(M1)), 'NO_AUTENTICADO');
    assert.equal(env.llamar('auth.login', { identificador: 'nuevo-m1@demo.es', password: env.pw }).ok, true);
    esError(env.llamar('auth.login', { identificador: M1, password: env.pw }), 'CREDENCIALES');
  });

  test('desactivar a un usuario con guardias asignadas: no se le pueden asignar más', () => {
    const env = crear();
    env.guardia(M1, '2026-06-10');
    env.ok(ADM, 'usuarios.actualizar', edicion(env, M1, { activo: false }));
    esError(env.as(ADM, 'guardias.crear', { userId: env.id(M1), fecha: '2026-06-20', tipoId: env.tipo('Festivo 24 h').id }), 'DATOS');
  });

  test('id desconocido o malformado', () => {
    const env = crear();
    esError(env.as(ADM, 'usuarios.actualizar', Object.assign(edicion(env, 'medico2@demo.es'), { id: '00000000-0000-4000-8000-000000000000' })), 'NO_ENCONTRADO');
    esError(env.as(ADM, 'usuarios.actualizar', Object.assign(edicion(env, 'medico2@demo.es'), { id: 'x' })), 'DATOS');
    esError(env.as(ADM, 'usuarios.reenviarInvitacion', { id: '00000000-0000-4000-8000-000000000000' }), 'NO_ENCONTRADO');
  });

  test('reenviar invitación: envía correo; falla si la cuenta está desactivada', () => {
    const env = crear();
    env.correos.length = 0;
    const r = env.ok(ADM, 'usuarios.reenviarInvitacion', { id: env.id('medico2@demo.es') });
    assert.match(r.mensaje, /medico2@demo\.es/);
    assert.equal(env.correos.length, 1);
    env.ok(ADM, 'usuarios.actualizar', edicion(env, 'medico2@demo.es', { activo: false }));
    esError(env.as(ADM, 'usuarios.reenviarInvitacion', { id: env.id('medico2@demo.es') }), 'DATOS');
  });
});

describe('usuarios: companeros.listar para administradores', () => {
  test('el admin ve a todo el personal activo salvo él mismo, con claves mínimas', () => {
    const env = crear();
    const r = env.ok(ADM, 'companeros.listar', {});
    assert.equal(r.length, env.filas('Usuarios').filter((u) => u.activo === '1').length - 1);
    assert.ok(r.length >= 12);
    assert.ok(!r.some((c) => c.id === env.id(ADM)));
    for (const c of r) assert.deepEqual(Object.keys(c).sort(), ['categoria', 'id', 'nombre']);
  });
});
