'use strict';
/** Regresiones de la revisión de código 1.2.1. */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { crear, esError, HORA, MIN } = require('./_helpers');
const { crearEntorno } = require('../dev/gas-mock');

const SA = 'sa@demo.es', M1 = 'medico1@demo.es', M2 = 'medico2@demo.es';

describe('tipos de guardia', () => {
  test('editar un tipo sin indicar «dias» conserva los días en que se puede asignar', () => {
    const env = crear();
    const t = env.tipo('Laborable 17 h');
    const base = { id: t.id, nombre: t.nombre, horaInicio: t.horaInicio, duracionHoras: t.duracionHoras, color: '#112233' };
    assert.equal(env.ok(SA, 'tipos.guardar', base).dias, 'laborable');
    assert.equal(env.ok(SA, 'tipos.guardar', { ...base, dias: 'todos' }).dias, 'todos');
  });
});

describe('límites por ventana de tiempo', () => {
  test('un goteo lento de peticiones anónimas no acaba bloqueando el acceso', () => {
    const env = crear();
    for (let i = 0; i < 200; i++) {
      env.avanzar(50 * 1000);
      assert.equal(env.llamar('auth.solicitarRecuperacion', { identificador: `z${i}@nadie.es` }).ok, true);
    }
  });

  test('insistir en recuperar la contraseña no alarga la espera de una hora', () => {
    const env = crear();
    for (let i = 0; i < 6; i++) { env.llamar('auth.solicitarRecuperacion', { identificador: M1 }); env.avanzar(9 * MIN); }
    assert.equal(env.correos.length, 3);
    env.avanzar(HORA - 54 * MIN + 1000);
    env.llamar('auth.solicitarRecuperacion', { identificador: M1 });
    assert.equal(env.correos.length, 4);
  });
});

describe('incidencias abiertas', () => {
  function conIncidencia() {
    const env = crear();
    const g = env.guardia(M1, '2026-06-10');
    env.ok(M1, 'incidencias.crear', { guardiaId: g.id, causa: 'it' });
    return { env, g };
  }

  test('reasignar la guardia desde el calendario la da por cubierta', () => {
    const { env, g } = conIncidencia();
    env.ok(SA, 'guardias.actualizar', { id: g.id, userId: env.id(M2), fecha: g.fecha, tipoId: g.tipoId });
    const [i] = env.ok(SA, 'incidencias.listar', {});
    assert.equal(i.estado, 'cubierta');
    assert.equal(i.sustituto.id, env.id(M2));
  });

  test('editar solo las notas no la cierra; eliminar la guardia la anula', () => {
    const { env, g } = conIncidencia();
    env.ok(SA, 'guardias.actualizar', { id: g.id, userId: g.userId, fecha: g.fecha, tipoId: g.tipoId, notas: 'x' });
    assert.equal(env.filas('Incidencias')[0].estado, 'abierta');
    env.ok(SA, 'guardias.eliminar', { id: g.id });
    assert.equal(env.filas('Incidencias')[0].estado, 'anulada');
  });

  test('no se puede permutar, no se ofrece y no se revela el motivo', () => {
    const { env, g } = conIncidencia();
    const otra = env.guardia(M2, '2026-06-17');
    const r = env.as(M2, 'cambios.crear', { tipo: 'intercambio', guardiaOrigenId: otra.id, destinatarioId: env.id(M1), guardiaDestinoId: g.id });
    esError(r, 'REGLAS');
    assert.ok(!/incidencia/i.test(r.error.mensaje));
    assert.deepEqual(env.ok(M2, 'companeros.guardias', { userId: env.id(M1) }), []);
  });
});

describe('correo', () => {
  test('si el correo no sale, se dice', () => {
    const env = crear();
    env.contexto.MailApp.sendEmail = () => { throw new Error('cuota'); };
    esError(env.as(SA, 'usuarios.reenviarInvitacion', { id: env.id(M1) }), 'CORREO');
    const u = env.ok(SA, 'usuarios.crear', { email: 'n@demo.es', nombre: 'N', categoria: 'TES' });
    assert.equal(u.correoEnviado, false);
  });

  test('las copias ocultas se reparten en mensajes de 40 como máximo', () => {
    const env = crear();
    const todos = Array.from({ length: 95 }, (_, i) => `p${i}@demo.es`);
    assert.equal(env.contexto.enviarCorreo_('a@demo.es', 'x', 'y', todos), true);
    assert.deepEqual(env.correos.map((c) => c.bcc.split(',').length), [40, 40, 15]);
    assert.deepEqual(env.correos.flatMap((c) => c.bcc.split(',')), todos);
  });
});

describe('instalación', () => {
  test('sin rellenar SETUP no escribe nada; después usa los valores correctos', () => {
    const env = crearEntorno();
    const S = env.contexto.SETUP;
    assert.throws(() => env.contexto.instalar(), /EMAIL_SA/);
    S.EMAIL_SA = 'yo@centro.es';
    assert.throws(() => env.contexto.instalar(), /URL_WEB/);
    assert.deepEqual(Object.keys(env.libro.hojas), []);
    S.URL_WEB = 'https://web.example/';
    env.contexto.instalar();
    assert.match(env.correos[0].htmlBody, /https:\/\/web\.example\/#\/restablecer/);
  });

  test('repara la URL de ejemplo de un intento anterior y no toca una ya configurada', () => {
    const env = crearEntorno();
    const url = () => env.filas('Config').find((c) => c.clave === 'URL_WEB');
    Object.assign(env.contexto.SETUP, { EMAIL_SA: 'yo@centro.es', URL_WEB: 'https://web.example/' });
    env.contexto.instalar();
    env.contexto.tabla_('Config').actualizar({ ...url(), valor: 'https://TU-USUARIO.github.io/x/' });
    env.contexto.instalar();
    assert.equal(url().valor, 'https://web.example/');
    env.contexto.SETUP.URL_WEB = 'https://TU-USUARIO.github.io/gestorGuardias/'; // al actualizar se pega el Setup.gs original
    env.contexto.instalar();
    assert.equal(url().valor, 'https://web.example/');
  });
});
