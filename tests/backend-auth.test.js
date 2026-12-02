'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, MIN, HORA, DIA, PW_A, PW_B, PW_C, tokenDeCorreo } = require('./_helpers');

const MSG = 'Credenciales incorrectas.';
const login = (env, ident, password) => env.llamar('auth.login', { identificador: ident, password });

describe('auth: login e identificadores', () => {
  const env = crear();

  test('login por correo con mayúsculas y espacios', () => {
    const r = login(env, '  MEDICO1@Demo.ES ', env.pw);
    assert.equal(r.ok, true);
    assert.match(r.datos.token, /^[0-9a-f]{64}$/);
    assert.equal(r.datos.usuario.email, 'medico1@demo.es');
  });

  test('login por colegiado con puntos, espacios, guiones y minúsculas', () => {
    for (const ident of ['280811111', ' 280.811.111 ', '280-811-111', '28 08 11111']) {
      const r = login(env, ident, env.pw);
      assert.equal(r.ok, true, ident + ' ' + JSON.stringify(r));
      assert.equal(r.datos.usuario.email, 'medico1@demo.es');
    }
  });

  test('colegiado alfanumérico se normaliza a mayúsculas', () => {
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'letras@demo.es', nombre: 'L', categoria: 'Medicina', colegiado: 'ab-12.3' });
    env.ok('admin@demo.es', 'usuarios.listar', {});
    env.llamar('auth.restablecer', { token: env.tokenCorreo('letras@demo.es'), password: env.pw });
    for (const ident of ['ab123', 'AB 123', 'aB.1-23']) {
      assert.equal(login(env, ident, env.pw).ok, true, ident);
    }
  });

  test('respuesta de login no contiene datos sensibles y usa lista blanca', () => {
    const r = login(env, 'medico1@demo.es', env.pw);
    assert.deepEqual(Object.keys(r.datos.usuario).sort(), ['apellidos', 'categoria', 'centro', 'colegiado', 'email', 'id', 'nombre', 'rol', 'tipoPersonal']);
  });

  test('auth.yo devuelve el usuario de la sesión', () => {
    assert.equal(env.ok('medico1@demo.es', 'auth.yo', {}).email, 'medico1@demo.es');
  });
});

describe('auth: errores genéricos', () => {
  const env = crear();
  env.ok('admin@demo.es', 'usuarios.actualizar', Object.assign({ id: env.id('medico3@demo.es'), email: 'medico3@demo.es', nombre: 'Jorge', categoria: 'Medicina', activo: false }));

  test('contraseña incorrecta, usuario inexistente y usuario inactivo dan el mismo error', () => {
    const casos = [
      login(env, 'medico1@demo.es', PW_A),
      login(env, 'nadie@demo.es', env.pw),
      login(env, '99999999', env.pw),
      login(env, 'medico3@demo.es', env.pw)
    ];
    for (const r of casos) {
      esError(r, 'CREDENCIALES');
      assert.equal(r.error.mensaje, MSG);
    }
    assert.equal(new Set(casos.map((r) => JSON.stringify(r))).size, 1);
  });

  test('contraseña mal formada se rechaza', () => {
    const malas = ['', 'abc', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 12345, null, undefined, {}, [], ' ' + 'a'.repeat(63)];
    for (const p of malas) esError(login(env, 'medico1@demo.es', p), 'DATOS');
  });

  test('identificador vacío, de tipo incorrecto o demasiado largo da error genérico', () => {
    for (const i of ['', '   ', null, 123, {}, 'a'.repeat(300) + '@x.es']) {
      const r = login(env, i, env.pw);
      esError(r, 'CREDENCIALES');
      assert.equal(r.error.mensaje, MSG);
    }
  });

  test('un usuario pendiente de activar (sin contraseña) no puede entrar', () => {
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'pend@demo.es', nombre: 'P', categoria: 'TES' });
    esError(login(env, 'pend@demo.es', PW_A), 'CREDENCIALES');
  });
});

describe('auth: bloqueo por intentos', () => {
  test('tras 5 fallos el 6.º intento, aunque sea correcto, queda BLOQUEADO y se desbloquea a los 15 min', () => {
    const env = crear();
    for (let i = 0; i < 5; i++) esError(login(env, 'enfermero2@demo.es', PW_A), 'CREDENCIALES');
    esError(login(env, 'enfermero2@demo.es', env.pw), 'BLOQUEADO');
    // La variante con otro formato de identificador comparte contador
    esError(login(env, ' ENFERMERO2@demo.es', env.pw), 'BLOQUEADO');
    env.avanzar(14 * MIN);
    esError(login(env, 'enfermero2@demo.es', env.pw), 'BLOQUEADO');
    env.avanzar(61 * 1000 + MIN);
    assert.equal(login(env, 'enfermero2@demo.es', env.pw).ok, true);
  });

  test('el bloqueo también se aplica a identificadores inexistentes (sin revelar si existen)', () => {
    const env = crear();
    for (let i = 0; i < 5; i++) esError(login(env, 'fantasma@demo.es', env.pw), 'CREDENCIALES');
    esError(login(env, 'fantasma@demo.es', env.pw), 'BLOQUEADO');
  });

  test('un login correcto reinicia el contador', () => {
    const env = crear();
    for (let i = 0; i < 4; i++) esError(login(env, 'medico2@demo.es', PW_A), 'CREDENCIALES');
    assert.equal(login(env, 'medico2@demo.es', env.pw).ok, true);
    for (let i = 0; i < 4; i++) esError(login(env, 'medico2@demo.es', PW_A), 'CREDENCIALES');
    assert.equal(login(env, 'medico2@demo.es', env.pw).ok, true);
  });

  test('el bloqueo de un usuario no afecta a otro', () => {
    const env = crear();
    for (let i = 0; i < 6; i++) login(env, 'medico1@demo.es', PW_A);
    assert.equal(login(env, 'medico2@demo.es', env.pw).ok, true);
  });
});

describe('auth: sesiones', () => {
  test('caduca tras 14 días sin uso', () => {
    const env = crear();
    const t = env.loginOk('medico1@demo.es');
    env.avanzar(13 * DIA);
    assert.equal(env.llamar('auth.yo', {}, t).ok, true); // refresca el último uso
    env.avanzar(13 * DIA);
    assert.equal(env.llamar('auth.yo', {}, t).ok, true);
    env.avanzar(14 * DIA + MIN);
    esError(env.llamar('auth.yo', {}, t), 'NO_AUTENTICADO');
  });

  test('caduca a los 30 días aunque se use continuamente', () => {
    const env = crear();
    const t = env.loginOk('medico1@demo.es');
    for (let i = 0; i < 3; i++) {
      env.avanzar(9 * DIA);
      assert.equal(env.llamar('auth.yo', {}, t).ok, true, 'día ' + (i + 1) * 9);
    }
    env.avanzar(3 * DIA + HORA); // día 30 y 1 h
    esError(env.llamar('auth.yo', {}, t), 'NO_AUTENTICADO');
  });

  test('logout invalida el token y el segundo logout falla', () => {
    const env = crear();
    const t = env.loginOk('medico1@demo.es');
    assert.equal(env.llamar('auth.logout', {}, t).ok, true);
    esError(env.llamar('auth.yo', {}, t), 'NO_AUTENTICADO');
    esError(env.llamar('auth.logout', {}, t), 'NO_AUTENTICADO');
    assert.equal(env.filas('Sesiones').filter((s) => s.userId === env.id('medico1@demo.es')).length, 1); // la de la semilla
  });

  test('logout solo cierra la sesión actual', () => {
    const env = crear();
    const t1 = env.loginOk('medico1@demo.es');
    const t2 = env.loginOk('medico1@demo.es');
    env.llamar('auth.logout', {}, t1);
    assert.equal(env.llamar('auth.yo', {}, t2).ok, true);
  });

  test('formatos de token inválidos', () => {
    const env = crear();
    const malos = [undefined, null, '', 'xyz', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), 123, [], {}, true,
      env.tok('medico1@demo.es').toUpperCase(), env.tok('medico1@demo.es') + ' ', 'a'.repeat(64)];
    for (const t of malos) esError(env.llamar('auth.yo', {}, t), 'NO_AUTENTICADO');
  });

  test('en la hoja solo se guarda el hash del token, no el token', () => {
    const env = crear();
    const t = env.loginOk('medico1@demo.es');
    const filas = env.filas('Sesiones');
    assert.ok(!filas.some((s) => s.tokenHash === t));
    assert.ok(JSON.stringify(env.libro.hojas.Sesiones.datos).indexOf(t) < 0);
  });
});

describe('auth: recuperación de contraseña', () => {
  test('misma respuesta genérica para existente, inexistente, inactivo y datos inválidos', () => {
    const env = crear();
    env.ok('admin@demo.es', 'usuarios.actualizar', { id: env.id('medico3@demo.es'), email: 'medico3@demo.es', nombre: 'Jorge', categoria: 'Medicina', activo: false });
    env.correos.length = 0;
    const rs = [
      env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' }),
      env.llamar('auth.solicitarRecuperacion', { identificador: 'nadie@demo.es' }),
      env.llamar('auth.solicitarRecuperacion', { identificador: '12345678' }),
      env.llamar('auth.solicitarRecuperacion', { identificador: 'medico3@demo.es' }),
      env.llamar('auth.solicitarRecuperacion', { identificador: '' }),
      env.llamar('auth.solicitarRecuperacion', { identificador: { a: 1 } }),
      env.llamar('auth.solicitarRecuperacion', {}),
      env.llamar('auth.solicitarRecuperacion')
    ];
    for (const r of rs) assert.equal(r.ok, true);
    assert.equal(new Set(rs.map((r) => JSON.stringify(r))).size, 1);
    assert.equal(env.correos.length, 1);
    assert.equal(env.correos[0].to, 'medico1@demo.es');
  });

  test('por colegiado también envía el correo al email del usuario', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: '280.822.222' });
    assert.equal(env.correos.length, 1);
    assert.equal(env.correos[0].to, 'medico2@demo.es');
  });

  test('máximo 3 correos por hora y se recupera pasada la hora', () => {
    const env = crear();
    env.correos.length = 0;
    for (let i = 0; i < 6; i++) {
      const r = env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
      assert.equal(r.ok, true);
    }
    assert.equal(env.correos.length, 3);
    env.avanzar(HORA + MIN);
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    assert.equal(env.correos.length, 4);
  });

  test('el enlace es de un solo uso, caduca a los 60 minutos y el nuevo invalida el anterior', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t1 = tokenDeCorreo(env.correos[0]);
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t2 = tokenDeCorreo(env.correos[1]);
    assert.notEqual(t1, t2);
    esError(env.llamar('auth.restablecer', { token: t1, password: PW_B }), 'ENLACE');
    env.avanzar(59 * MIN);
    assert.equal(env.llamar('auth.restablecer', { token: t2, password: PW_B }).ok, true);
    esError(env.llamar('auth.restablecer', { token: t2, password: PW_C }), 'ENLACE');
    // y no cambió la contraseña con el reuso
    assert.equal(login(env, 'medico1@demo.es', PW_B).ok, true);
  });

  test('el enlace caduca a los 61 minutos', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t = tokenDeCorreo(env.correos[0]);
    env.avanzar(61 * MIN);
    const r = env.llamar('auth.restablecer', { token: t, password: PW_B });
    esError(r, 'ENLACE');
    assert.equal(login(env, 'medico1@demo.es', env.pw).ok, true);
  });

  test('tokens de restablecimiento mal formados o desconocidos', () => {
    const env = crear();
    for (const t of [undefined, null, '', 'abc', 'a'.repeat(64), 'A'.repeat(64), 123, [], {}]) {
      esError(env.llamar('auth.restablecer', { token: t, password: PW_B }), 'ENLACE');
    }
    esError(env.llamar('auth.restablecer', { password: PW_B }), 'ENLACE');
  });

  test('contraseña inválida no consume el enlace', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t = tokenDeCorreo(env.correos[0]);
    esError(env.llamar('auth.restablecer', { token: t, password: 'corta' }), 'DATOS');
    assert.equal(env.llamar('auth.restablecer', { token: t, password: PW_B }).ok, true);
  });

  test('restablecer revoca todas las sesiones, cambia la contraseña y limpia el bloqueo', () => {
    const env = crear();
    const t1 = env.loginOk('medico1@demo.es');
    const t2 = env.loginOk('medico1@demo.es');
    for (let i = 0; i < 5; i++) login(env, 'medico1@demo.es', PW_A);
    esError(login(env, 'medico1@demo.es', env.pw), 'BLOQUEADO');
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' }); // aún se envía aunque esté bloqueado el login
    assert.equal(env.correos.length, 1);
    env.llamar('auth.restablecer', { token: tokenDeCorreo(env.correos[0]), password: PW_B });
    for (const t of [t1, t2, env.tok('medico1@demo.es')]) esError(env.llamar('auth.yo', {}, t), 'NO_AUTENTICADO');
    esError(login(env, 'medico1@demo.es', env.pw), 'CREDENCIALES');
    assert.equal(login(env, 'medico1@demo.es', PW_B).ok, true);
  });

  test('un usuario desactivado tras pedir el enlace no puede restablecer', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t = tokenDeCorreo(env.correos[0]);
    env.ok('admin@demo.es', 'usuarios.actualizar', { id: env.id('medico1@demo.es'), email: 'medico1@demo.es', nombre: 'Luis', categoria: 'Medicina', activo: false });
    esError(env.llamar('auth.restablecer', { token: t, password: PW_B }), 'ENLACE');
  });

  test('el correo de recuperación no filtra información sensible y la hoja Tokens guarda solo hashes', () => {
    const env = crear();
    env.correos.length = 0;
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    const t = tokenDeCorreo(env.correos[0]);
    assert.ok(env.filas('Tokens').every((x) => x.tokenHash !== t));
    assert.match(env.correos[0].htmlBody, /60 minutos/);
  });
});

describe('auth: cambiarPassword', () => {
  test('exige la contraseña actual correcta; mantiene la sesión actual y revoca las demás', () => {
    const env = crear();
    const actual = env.tok('medico1@demo.es');
    const otra = env.loginOk('medico1@demo.es');
    esError(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: PW_A, nueva: PW_B }), 'CREDENCIALES');
    assert.equal(env.llamar('auth.yo', {}, otra).ok, true, 'un fallo no revoca sesiones');
    const r = env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: env.pw, nueva: PW_B });
    assert.equal(r.ok, true);
    assert.equal(env.llamar('auth.yo', {}, actual).ok, true);
    esError(env.llamar('auth.yo', {}, otra), 'NO_AUTENTICADO');
    esError(login(env, 'medico1@demo.es', env.pw), 'CREDENCIALES');
    assert.equal(login(env, 'medico1@demo.es', PW_B).ok, true);
  });

  test('rechaza valores mal formados y requiere sesión', () => {
    const env = crear();
    esError(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: env.pw, nueva: 'x' }), 'DATOS');
    esError(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: 'x', nueva: PW_B }), 'DATOS');
    esError(env.as('medico1@demo.es', 'auth.cambiarPassword', {}), 'DATOS');
    esError(env.llamar('auth.cambiarPassword', { actual: env.pw, nueva: PW_B }), 'NO_AUTENTICADO');
  });

  test('tras 5 intentos fallidos se bloquea incluso con la contraseña correcta', () => {
    const env = crear();
    for (let i = 0; i < 5; i++) esError(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: PW_A, nueva: PW_B }), 'CREDENCIALES');
    esError(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: env.pw, nueva: PW_B }), 'BLOQUEADO');
    env.avanzar(16 * MIN);
    assert.equal(env.as('medico1@demo.es', 'auth.cambiarPassword', { actual: env.pw, nueva: PW_B }).ok, true);
  });
});

describe('auth: invitaciones', () => {
  test('enlace de invitación válido 72 h y de un solo uso', () => {
    const env = crear();
    env.correos.length = 0;
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'nuevo@demo.es', nombre: 'Nuevo', categoria: 'TES' });
    const t = tokenDeCorreo(env.correos[0]);
    assert.match(env.correos[0].htmlBody, /72 horas/);
    env.avanzar(71 * HORA);
    assert.equal(env.llamar('auth.restablecer', { token: t, password: PW_B }).ok, true);
    esError(env.llamar('auth.restablecer', { token: t, password: PW_C }), 'ENLACE');
    assert.equal(login(env, 'nuevo@demo.es', PW_B).ok, true);
  });

  test('enlace de invitación caducado a las 72 h + 1 min', () => {
    const env = crear();
    env.correos.length = 0;
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'nuevo@demo.es', nombre: 'Nuevo', categoria: 'TES' });
    const t = tokenDeCorreo(env.correos[0]);
    env.avanzar(72 * HORA + MIN);
    esError(env.llamar('auth.restablecer', { token: t, password: PW_B }), 'ENLACE');
    // pidiendo recuperación se genera una nueva invitación (la cuenta no tiene contraseña)
    env.llamar('auth.solicitarRecuperacion', { identificador: 'nuevo@demo.es' });
    const t2 = env.tokenCorreo('nuevo@demo.es');
    assert.equal(env.llamar('auth.restablecer', { token: t2, password: PW_B }).ok, true);
  });

  test('reenviar invitación invalida el enlace anterior', () => {
    const env = crear();
    env.correos.length = 0;
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'nuevo@demo.es', nombre: 'Nuevo', categoria: 'TES' });
    const t1 = tokenDeCorreo(env.correos[0]);
    const u = env.filas('Usuarios').find((x) => x.email === 'nuevo@demo.es');
    env.ok('admin@demo.es', 'usuarios.reenviarInvitacion', { id: u.id });
    const t2 = tokenDeCorreo(env.correos[1]);
    esError(env.llamar('auth.restablecer', { token: t1, password: PW_B }), 'ENLACE');
    assert.equal(env.llamar('auth.restablecer', { token: t2, password: PW_B }).ok, true);
  });
});

describe('auth: los hashes nunca salen por la API', () => {
  test('ninguna respuesta contiene passHash/passSalt ni los valores almacenados', () => {
    const env = crear({ conGuardias: true });
    const sa = 'sa@demo.es';
    const g = env.ok(sa, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-07-15' });
    env.ok(sa, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-06-30', userId: env.id('medico1@demo.es') });
    env.ok(sa, 'usuarios.listar', {});
    env.ok(sa, 'auditoria.listar', {});
    env.ok(sa, 'config.datos', {});
    env.llamar('config.publica', {});
    env.ok(sa, 'auth.yo', {});
    env.ok(sa, 'companeros.listar', {});
    env.ok(sa, 'cambios.listar', {});
    for (const e of ['medico1@demo.es', 'enfermera1@demo.es', 'admin@demo.es']) {
      env.ok(e, 'auth.yo', {});
      env.ok(e, 'companeros.listar', {});
      env.ok(e, 'guardias.listar', { desde: '2026-06-01', hasta: '2026-07-15' });
      env.ok(e, 'cambios.listar', {});
    }
    env.llamar('auth.solicitarRecuperacion', { identificador: 'medico1@demo.es' });
    env.llamar('auth.login', { identificador: 'medico2@demo.es', password: env.pw });
    env.llamar('auth.login', { identificador: 'medico2@demo.es', password: PW_A });
    env.ok('admin@demo.es', 'usuarios.crear', { email: 'x@demo.es', nombre: 'X', categoria: 'TES' });
    env.ok('medico1@demo.es', 'auth.cambiarPassword', { actual: env.pw, nueva: PW_B });
    assert.ok(g.length > 0);

    const json = JSON.stringify(env.respuestas);
    assert.ok(!/passHash|passSalt/i.test(json));
    const usuarios = env.filas('Usuarios');
    assert.ok(usuarios.some((u) => u.passHash));
    for (const u of usuarios) {
      for (const v of [u.passHash, u.passSalt]) if (v) assert.ok(!json.includes(v), 'filtrado valor secreto de ' + u.email);
    }
    for (const s of env.filas('Sesiones')) assert.ok(!json.includes(s.tokenHash));
    assert.ok(!json.includes(env.pw), 'la contraseña derivada no debe devolverse');
  });
});
