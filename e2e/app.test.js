'use strict';
/**
 * Pruebas de extremo a extremo: navegador real (Playwright/Chromium) contra el servidor de desarrollo.
 * Uso: npm run test:e2e   (CAPTURAS=1 guarda capturas en ./capturas)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const PUERTO = Number(process.env.PUERTO_E2E || 8123); // configurable para lanzar varias partes a la vez
process.env.PORT = String(PUERTO);
const BASE = `http://localhost:${PUERTO}/`;
const PW = 'demo-guardias-2026';
const CAPTURAS = process.env.CAPTURAS ? path.join(__dirname, '..', 'capturas') : null;
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true });

let servidor, navegador;
const erroresConsola = [];

before(async () => {
  servidor = require('../dev/server.js');
  navegador = await chromium.launch();
});
after(async () => {
  await navegador.close();
  servidor.close();
});

async function nuevaPagina(opciones = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 }, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...opciones });
  const pagina = await contexto.newPage();
  pagina.on('console', (m) => { if (m.type() === 'error') erroresConsola.push(m.text()); });
  pagina.on('pageerror', (e) => erroresConsola.push(String(e)));
  return pagina;
}

async function entrar(pagina, identificador, password = PW) {
  await pagina.goto(BASE + '#/login');
  await pagina.getByLabel('Correo electrónico o nº de colegiado').fill(identificador);
  await pagina.getByLabel('Contraseña', { exact: true }).fill(password);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.locator('.fc-view-harness').waitFor();
}

async function captura(pagina, nombre) {
  if (CAPTURAS) await pagina.screenshot({ path: path.join(CAPTURAS, nombre + '.png'), fullPage: true });
}

async function correos() {
  const r = await fetch(BASE + 'dev/correos');
  return r.json();
}

test('login incorrecto muestra error genérico', async () => {
  const p = await nuevaPagina();
  await p.goto(BASE);
  await captura(p, '01-login');
  await p.getByLabel('Correo electrónico o nº de colegiado').fill('medico1@demo.es');
  await p.getByLabel('Contraseña', { exact: true }).fill('incorrecta-123');
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByText('Credenciales incorrectas.').waitFor();
  await p.context().close();
});

test('profesional entra con su nº de colegiado y solo ve sus guardias', async () => {
  const p = await nuevaPagina();
  await entrar(p, '2808-11111');
  await p.getByRole('heading', { name: 'Mis guardias' }).waitFor();
  await p.locator('.fc-event').first().waitFor();
  const titulos = await p.locator('.fc-event').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
  assert.ok(titulos.length > 0);
  for (const t of titulos) assert.match(t, /^Luis García Pérez/);
  // Sin acceso a Personal ni Ajustes
  assert.equal(await p.getByRole('link', { name: 'Personal' }).count(), 0);
  await p.goto(BASE + '#/personal');
  await p.getByRole('heading', { name: 'Mis guardias' }).waitFor();
  await captura(p, '02-calendario-profesional');
  await p.context().close();
});

test('flujo completo de permuta: propuesta, aceptación y aprobación (Cap. VI)', async () => {
  // 1. medico1 propone una permuta a medico2 (solo guardias de la misma duración)
  const p1 = await nuevaPagina();
  await entrar(p1, 'medico1@demo.es');
  await p1.getByRole('link', { name: 'Permutas' }).first().click();
  await p1.getByRole('button', { name: 'Proponer permuta' }).click();
  const dialogo = p1.getByRole('dialog');
  assert.equal(await dialogo.getByText('Cesión').count(), 0, 'las cesiones están desactivadas por defecto');
  const selMia = dialogo.getByLabel('Tu guardia');
  const selSuya = dialogo.getByLabel('Guardia de tu compañero que harías tú');
  await dialogo.getByLabel('Compañero/a').selectOption({ label: 'Marta López Sanz' });
  await dialogo.getByLabel('Motivo').fill('Viaje familiar');
  // Prueba combinaciones hasta encontrar una permuta que cumpla el reglamento (descansos, límites…)
  let enviada = false;
  const nMias = await selMia.locator('option').count();
  for (let i = 0; i < nMias && !enviada; i++) {
    await selMia.selectOption({ index: i });
    await p1.waitForTimeout(400);
    const nSuyas = await selSuya.locator('option').count();
    for (let j = 1; j < nSuyas && !enviada; j++) {
      await selSuya.selectOption({ index: j });
      await dialogo.getByRole('button', { name: 'Enviar propuesta' }).click();
      const r = await Promise.race([
        p1.getByText('Propuesta enviada').waitFor().then(() => true),
        dialogo.locator('.error-formulario').waitFor().then(() => false)
      ]);
      if (r) enviada = true;
      else assert.match(await dialogo.locator('.error-formulario').innerText(), /descanso|máximo|coincide|duración|solapa/i);
    }
  }
  assert.ok(enviada, 'se encontró una permuta válida');
  await p1.getByText('Esperando al compañero').first().waitFor();
  assert.ok(!/\bnull\b|undefined/.test(await p1.locator('main').innerText()), 'no se muestran null/undefined');
  const correoCompanero = (await correos()).find((c) => c.to === 'medico2@demo.es');
  assert.ok(correoCompanero, 'se notifica al compañero');
  await p1.context().close();

  // 2. medico2 acepta
  const p2 = await nuevaPagina();
  await entrar(p2, 'medico2@demo.es');
  await p2.locator('[data-insignia="cambios"]').first().waitFor({ state: 'visible' });
  await p2.getByRole('link', { name: /Permutas/ }).first().click();
  await p2.getByRole('heading', { name: /Esperan tu respuesta/ }).waitFor();
  await p2.getByRole('button', { name: 'Aceptar' }).click();
  await p2.getByRole('dialog').getByRole('button', { name: 'Aceptar' }).click();
  await p2.getByText('Has aceptado la permuta').waitFor();
  await p2.context().close();

  // 3. la administración aprueba
  const p3 = await nuevaPagina();
  await entrar(p3, 'admin@demo.es');
  await p3.getByRole('link', { name: /Permutas/ }).first().click();
  await p3.getByRole('heading', { name: /Pendientes de supervisión/ }).waitFor();
  await captura(p3, '04-cambios-admin');
  await p3.getByRole('button', { name: 'Aprobar' }).first().click();
  await p3.getByRole('dialog').getByRole('button', { name: 'Aprobar y aplicar' }).click();
  await p3.getByText('Permuta aprobada: las guardias se han actualizado.').waitFor();
  await p3.context().close();
});

test('administración crea, edita y elimina guardias respetando el horario del reglamento (Cap. II)', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.getByRole('heading', { name: 'Calendario de guardias' }).waitFor();
  await captura(p, '05-calendario-admin');
  await p.getByRole('button', { name: 'Nueva guardia' }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Profesional').selectOption({ label: 'Rosa Díaz Moreno — Celador' });
  await d.getByLabel('Fecha de inicio').fill('2027-06-16'); // miércoles laborable
  const tipos = await d.getByLabel('Tipo de guardia').locator('option').allInnerTexts();
  assert.deepEqual(tipos, ['Laborable 17 h (15:00, 17 h)'], 'en laborable solo se ofrece la guardia de 15:00 a 08:00');
  await d.getByLabel('Notas').fill('=HYPERLINK("http://x")');
  await d.getByText(/Día laborable\. Horario:/).waitFor();
  await captura(p, '06-nueva-guardia');
  await d.getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.getByText('Guardia creada.').waitFor();

  // Navegar a junio de 2027 y abrir la guardia
  for (let i = 0; i < 24 && !/junio de 2027/i.test(await p.locator('.fc-toolbar-title').innerText()); i++) {
    await p.locator('.fc-next-button').click();
  }
  await p.locator('.fc-event[title^="Rosa Díaz Moreno · Laborable 17 h · mié 16 jun 2027"]').first().click();
  await p.getByRole('dialog').getByText('=HYPERLINK("http://x")').waitFor();
  await p.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
  // Al pasar a sábado, solo se ofrece la guardia de 24 h
  await p.getByRole('dialog').getByLabel('Fecha de inicio').fill('2027-06-19');
  await p.getByRole('dialog').getByText(/Fin de semana\. Horario:/).waitFor();
  assert.deepEqual(await p.getByRole('dialog').getByLabel('Tipo de guardia').locator('option').allInnerTexts(), ['Festivo 24 h (08:00, 24 h)']);
  await p.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.getByText('Guardia actualizada.').waitFor();
  await p.locator('.fc-event[title^="Rosa Díaz Moreno · Festivo 24 h · sáb 19 jun 2027"]').first().click();
  await p.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await p.getByRole('dialog').last().getByRole('button', { name: 'Eliminar' }).click();
  await p.getByText('Guardia eliminada.').waitFor();
  await p.context().close();
});

test('incidencia comunicada por el profesional y cubierta por administración (Cap. VI)', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'medico2@demo.es');
  await p.getByRole('button', { name: /Lista/ }).click();
  await p.locator('.fc-list-event').first().waitFor();
  // Primera guardia futura sin incidencia
  const eventos = p.locator('.fc-list-event');
  const n = await eventos.count();
  let comunicada = false;
  for (let i = 0; i < n && !comunicada; i++) {
    await eventos.nth(i).click();
    const boton = p.getByRole('dialog').getByRole('button', { name: 'Comunicar incidencia' });
    if (await boton.count()) {
      await boton.click();
      await p.getByRole('dialog').getByLabel('Causa').selectOption('ingreso');
      await p.getByRole('dialog').getByRole('button', { name: 'Comunicar' }).click();
      await p.getByText('Incidencia comunicada').waitFor();
      comunicada = true;
    } else {
      await p.keyboard.press('Escape');
    }
  }
  assert.ok(comunicada);
  await p.context().close();
  assert.ok((await correos()).some((c) => /Incidencia en una guardia/.test(c.subject)), 'se avisa a administración');

  const a = await nuevaPagina();
  await entrar(a, 'admin@demo.es');
  await a.getByRole('link', { name: /Permutas/ }).first().click();
  await a.getByRole('heading', { name: /Incidencias por cubrir/ }).waitFor();
  await a.getByRole('button', { name: 'Buscar sustituto' }).first().click();
  const d = a.getByRole('dialog');
  await d.locator('.candidato, .aviso-regla').first().waitFor();
  await captura(a, '12-sustitucion');
  const texto = await d.locator('.lista-candidatos').innerText();
  assert.ok(!/Sergio Vidal/.test(texto), 'un residente no aparece como sustituto');
  assert.ok(!/Antonio Pardo/.test(texto), 'una persona exenta no aparece como sustituto');
  if (await d.locator('.candidato:not(.con-aviso)').count()) {
    await d.locator('.candidato:not(.con-aviso)').first().getByRole('button', { name: 'Asignar' }).click();
    await a.getByText(/Guardia asignada a/).waitFor();
  } else {
    // Nadie puede cubrirla sin incumplir el reglamento: se cierra la incidencia manualmente
    assert.match(texto, /Nadie de la categoría puede cubrir/);
    await d.getByRole('button', { name: 'Cerrar' }).click();
    await a.getByRole('button', { name: 'Cerrar sin sustituto' }).first().click();
    await a.getByRole('dialog').getByRole('button', { name: 'Cerrar incidencia' }).click();
    await a.getByText('Incidencia cerrada.').waitFor();
  }
  await a.context().close();
});

test('cómputo y planificación', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.getByRole('link', { name: 'Cómputo' }).first().click();
  await p.locator('.tabla-computo tbody tr').first().waitFor();
  await captura(p, '13-computo');
  await p.getByRole('link', { name: 'Planificación' }).first().click();
  await p.getByRole('heading', { name: 'Cuadrantes' }).waitFor();
  await p.getByText('Borrador (provisional)').first().waitFor();
  await p.getByText('Día de la Constitución').first().waitFor();
  await captura(p, '14-planificacion');
  await p.context().close();

  const u = await nuevaPagina();
  await entrar(u, 'medico1@demo.es');
  await u.getByRole('link', { name: 'Cómputo' }).first().click();
  await u.getByRole('heading', { name: 'Mi cómputo' }).waitFor();
  assert.equal(await u.getByRole('link', { name: 'Planificación' }).count(), 0);
  await u.context().close();
});

test('alta de personal, invitación por correo y activación de la cuenta', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.getByRole('link', { name: 'Personal' }).first().click();
  await p.getByRole('button', { name: 'Añadir persona' }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Nombre', { exact: true }).fill('Nuria');
  await d.getByLabel('Apellidos').fill('Prueba <script>alert(1)</script>');
  await d.getByLabel('Correo electrónico').fill('nuria@demo.es');
  await d.getByLabel('Nº de colegiado').fill('28999999');
  await d.getByLabel('Categoría').selectOption('Enfermería');
  assert.equal(await d.getByLabel('Rol').isDisabled(), true, 'admin no puede asignar roles');
  await d.getByRole('button', { name: 'Dar de alta' }).click();
  await p.getByText('Persona dada de alta').waitFor();
  await p.getByText('Prueba <script>alert(1)</script>, Nuria').waitFor(); // se muestra como texto, no se ejecuta
  await captura(p, '07-personal');
  await p.context().close();

  const invitacion = (await correos()).reverse().find((c) => c.to === 'nuria@demo.es');
  assert.ok(invitacion);
  assert.ok(!invitacion.htmlBody.includes('<script>'), 'el correo escapa el HTML');
  const enlace = /href="([^"]+)"/.exec(invitacion.htmlBody)[1].replace(/&amp;/g, '&');
  const n = await nuevaPagina();
  await n.goto(enlace);
  await n.getByRole('heading', { name: 'Activa tu cuenta' }).waitFor();
  assert.ok(!n.url().includes('token='), 'el token se retira de la URL');
  await n.getByLabel('Nueva contraseña').fill('corta');
  await n.getByLabel('Repite la contraseña').fill('corta');
  await n.getByRole('button', { name: 'Activar cuenta' }).click();
  await n.getByText(/al menos 10 caracteres/).waitFor();
  await n.getByLabel('Nueva contraseña').fill('mi frase secreta larga');
  await n.getByLabel('Repite la contraseña').fill('mi frase secreta larga');
  await n.getByRole('button', { name: 'Activar cuenta' }).click();
  await n.getByRole('heading', { name: 'Iniciar sesión' }).waitFor();
  await entrar(n, '28999999', 'mi frase secreta larga');
  await n.getByRole('heading', { name: 'Mis guardias' }).waitFor();
  await n.context().close();
});

test('recuperación de contraseña por correo', async () => {
  const p = await nuevaPagina();
  await p.goto(BASE + '#/login');
  await p.getByRole('link', { name: '¿Has olvidado tu contraseña?' }).click();
  await p.getByRole('heading', { name: 'Recuperar contraseña' }).waitFor();
  await p.getByLabel('Correo electrónico o nº de colegiado').fill('tes1@demo.es');
  await p.getByRole('button', { name: 'Enviar enlace' }).click();
  await p.getByText('Si los datos existen').waitFor();
  const correo = (await correos()).reverse().find((c) => c.to === 'tes1@demo.es');
  const enlace = /href="([^"]+)"/.exec(correo.htmlBody)[1].replace(/&amp;/g, '&');
  await p.goto(enlace);
  await p.getByRole('heading', { name: 'Nueva contraseña' }).waitFor();
  await p.getByLabel('Nueva contraseña').fill('otra frase nueva segura');
  await p.getByLabel('Repite la contraseña').fill('otra frase nueva segura');
  await p.getByRole('button', { name: 'Guardar contraseña' }).click();
  await p.getByRole('heading', { name: 'Iniciar sesión' }).waitFor();
  await entrar(p, 'tes1@demo.es', 'otra frase nueva segura');
  // El enlace no se puede reutilizar
  await p.goto(enlace);
  await p.getByLabel('Nueva contraseña').fill('tercera frase distinta');
  await p.getByLabel('Repite la contraseña').fill('tercera frase distinta');
  await p.getByRole('button', { name: 'Guardar contraseña' }).click();
  await p.getByText('Enlace no válido o caducado').waitFor();
  await p.context().close();
});

test('superadministrador accede a ajustes y auditoría; cerrar sesión borra datos locales', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'sa@demo.es');
  await p.getByRole('link', { name: 'Ajustes' }).first().click();
  await p.getByRole('heading', { name: 'Tipos de guardia' }).waitFor();
  await p.locator('.tabla-compacta tbody tr').first().waitFor();
  await captura(p, '08-ajustes');
  await p.getByRole('link', { name: 'Mi perfil' }).first().click();
  await captura(p, '09-perfil');
  await p.getByRole('button', { name: 'Cerrar sesión' }).last().click();
  await p.getByRole('heading', { name: 'Iniciar sesión' }).waitFor();
  const claves = await p.evaluate(() => Object.keys(localStorage));
  assert.deepEqual(claves, []);
  await p.context().close();
});

test('móvil: navegación inferior y vista de lista', async () => {
  const p = await nuevaPagina({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(p, 'enfermera1@demo.es');
  assert.equal(await p.locator('.nav-inferior').isVisible(), true);
  assert.equal(await p.locator('.nav-superior').isVisible(), false);
  await p.locator('.fc-list').waitFor();
  const anchoPagina = await p.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(anchoPagina <= 390, 'sin desplazamiento horizontal (' + anchoPagina + ')');
  await captura(p, '10-movil-calendario');
  await p.locator('.nav-inferior').getByRole('link', { name: /Permutas/ }).click();
  await p.getByRole('button', { name: 'Proponer permuta' }).click();
  await p.getByRole('dialog').waitFor();
  await captura(p, '11-movil-propuesta');
  await p.context().close();
});

test('importar cuadrante desde PDF (tabla persona × día), leído en el navegador', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.getByRole('link', { name: 'Planificación' }).first().click();
  await p.getByRole('link', { name: /Importar cuadrante/ }).click();
  await p.getByRole('heading', { name: 'Importar cuadrante' }).waitFor();
  await p.setInputFiles('#archivo-pdf', path.join(__dirname, '..', 'dev', 'ejemplos', 'cuadrante-matriz-2027-04.pdf'));
  await p.getByRole('heading', { name: '2. Revisa lo detectado' }).waitFor();
  // Las libranzas «L» no se importan; las guardias «G» sí
  assert.equal(await p.getByLabel('«L» (58)').isChecked(), false);
  assert.equal(await p.getByLabel('«G» (60)').isChecked(), true);
  await p.getByText('60 guardias').first().waitFor();
  assert.equal(await p.locator('#mes-cuadrante').inputValue(), '2027-04');
  await captura(p, '15-importar-revision');
  await p.getByRole('button', { name: 'Comprobar con el reglamento' }).click();
  await p.getByRole('heading', { name: '4. Resultado de la comprobación' }).waitFor();
  await captura(p, '16-importar-resultado');
  const boton = p.getByRole('button', { name: /^Importar \d+ guardias?/ });
  const n = Number((await boton.innerText()).match(/\d+/)[0]);
  assert.ok(n >= 30 && n <= 60, 'guardias válidas: ' + n);
  // Las que no se importan se explican con la regla incumplida (límite anual o descanso)
  const motivos = await p.locator('.fila-error .mensaje-fila').allInnerTexts();
  assert.equal(motivos.length, 60 - n);
  for (const m of motivos) assert.match(m, /máximo anual|descanso obligatorio|máximo mensual/);
  await boton.click();
  await p.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
  await p.getByRole('heading', { name: 'Cuadrante importado' }).waitFor();
  // Reimportar el mismo PDF no duplica nada
  await p.getByRole('button', { name: 'Importar otro archivo' }).click();
  await p.setInputFiles('#archivo-pdf', path.join(__dirname, '..', 'dev', 'ejemplos', 'cuadrante-matriz-2027-04.pdf'));
  await p.getByRole('button', { name: 'Comprobar con el reglamento' }).click();
  await p.getByRole('heading', { name: '4. Resultado de la comprobación' }).waitFor();
  await p.getByText(`${n} Ya existían`).waitFor();
  assert.equal(await p.getByRole('button', { name: /^Importar 0 guardias/ }).isDisabled(), true);
  await p.context().close();
});

test('importar cuadrante desde JSON de un chat de IA, con un nombre sin identificar', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.goto(BASE + '#/importar');
  await p.getByRole('button', { name: 'Ver instrucciones para el chat' }).click();
  await p.getByRole('dialog').getByText(/Protección de datos/).waitFor();
  assert.match(await p.getByRole('dialog').getByLabel('Instrucciones para el chat de IA').inputValue(), /"guardias"/);
  await p.getByRole('dialog').locator('.modal-pie').getByRole('button', { name: 'Cerrar' }).click();
  const json = JSON.stringify({ guardias: [
    { fecha: '2027-05-03', persona: 'García Pérez, Luis', notas: '' },
    { fecha: '04/05/2027', persona: 'Dra. M. López', notas: '' },
    { fecha: '2027-05-05', persona: 'Jorge M.', notas: 'DUDA: nombre poco legible' },
    { fecha: '2027-05-06', persona: 'Persona Desconocida', notas: '' }
  ] });
  await p.locator('#texto-json').fill('Aquí tienes el JSON:\n```json\n' + json + '\n```');
  await p.getByRole('button', { name: 'Leer JSON' }).click();
  await p.getByRole('heading', { name: '2. Revisa lo detectado' }).waitFor();
  await p.getByText(/nombre\(s\) del archivo sin identificar/).waitFor();
  await p.getByLabel('Profesional para «Persona Desconocida»').selectOption({ label: 'Castro Ruiz, Elena (Medicina)' });
  await p.getByText('4 guardias').first().waitFor();
  await p.locator('#opt-sustituir').uncheck();
  await p.getByRole('button', { name: 'Comprobar con el reglamento' }).click();
  await p.getByRole('heading', { name: '4. Resultado de la comprobación' }).waitFor();
  await p.getByText('DUDA: nombre poco legible').waitFor();
  await p.getByRole('button', { name: /^Importar 4 guardias/ }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
  await p.getByRole('heading', { name: 'Cuadrante importado' }).waitFor();
  await p.context().close();
});

test('al corregir el mes, el rango que se sustituye sigue al archivo', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.goto(BASE + '#/importar');
  await p.locator('#texto-json').fill(JSON.stringify({ guardias: [
    { fecha: '3', persona: 'García Pérez, Luis' }, { fecha: '10', persona: 'López Sanz, Marta' }
  ] }));
  await p.getByRole('button', { name: 'Leer JSON' }).click();
  await p.locator('#mes-cuadrante').fill('2027-09');
  await p.locator('#mes-cuadrante').dispatchEvent('change');
  await p.locator('#mes-cuadrante').fill('2027-10');
  await p.locator('#mes-cuadrante').dispatchEvent('change');
  assert.equal(await p.locator('#opt-desde').inputValue(), '2027-10-03');
  assert.equal(await p.locator('#opt-hasta').inputValue(), '2027-10-10');
  // Si la persona fija el rango a mano, se respeta
  await p.locator('#opt-hasta').fill('2027-10-31');
  await p.locator('#opt-hasta').dispatchEvent('change');
  await p.getByLabel('Profesional para «López Sanz, Marta»').selectOption('');
  assert.equal(await p.locator('#opt-hasta').inputValue(), '2027-10-31');
  await p.context().close();
});

test('editar un tipo de guardia en Ajustes conserva los días en que se puede asignar', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'sa@demo.es');
  await p.getByRole('link', { name: 'Ajustes' }).first().click();
  const tarjeta = p.locator('.tarjeta-tipo', { hasText: 'Laborable 17 h' });
  await tarjeta.getByRole('button', { name: 'Editar' }).click();
  assert.equal(await p.getByRole('dialog').getByLabel('Días en que se puede asignar').inputValue(), 'laborable');
  await p.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await p.getByText('Tipo guardado.').waitFor();
  await tarjeta.getByText('Solo días laborables').waitFor();
  await p.context().close();
});

test('sin errores de consola ni violaciones de CSP', () => {
  assert.deepEqual(erroresConsola.filter((e) => !/Failed to load resource: the server responded with a status of 40[14]/.test(e)), []);
});
