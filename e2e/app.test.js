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

const PUERTO = 8123;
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

test('flujo completo de intercambio: propuesta, aceptación y aprobación', async () => {
  // 1. medico1 propone intercambio a medico2
  const p1 = await nuevaPagina();
  await entrar(p1, 'medico1@demo.es');
  await p1.getByRole('link', { name: 'Cambios' }).first().click();
  await p1.getByRole('button', { name: 'Proponer cambio' }).click();
  const dialogo = p1.getByRole('dialog');
  await dialogo.getByLabel('Compañero/a').selectOption({ label: 'Marta López Sanz' });
  const opciones = dialogo.getByLabel('Guardia de tu compañero que harías tú').locator('option');
  await assert.doesNotReject(opciones.nth(1).waitFor({ state: 'attached' }));
  await dialogo.getByLabel('Guardia de tu compañero que harías tú').selectOption({ index: 1 });
  await dialogo.getByLabel('Motivo').fill('Viaje familiar');
  await captura(p1, '03-propuesta');
  await dialogo.getByRole('button', { name: 'Enviar propuesta' }).click();
  await p1.getByText('Propuesta enviada').waitFor();
  await p1.getByText('Esperando al compañero').first().waitFor();
  assert.ok(!/\bnull\b|undefined/.test(await p1.locator('main').innerText()), 'no se muestran null/undefined');
  const correoCompanero = (await correos()).find((c) => c.to === 'medico2@demo.es');
  assert.ok(correoCompanero, 'se notifica al compañero');
  await p1.context().close();

  // 2. medico2 acepta
  const p2 = await nuevaPagina();
  await entrar(p2, 'medico2@demo.es');
  await p2.locator('[data-insignia="cambios"]').first().waitFor({ state: 'visible' });
  await p2.getByRole('link', { name: /Cambios/ }).first().click();
  await p2.getByRole('heading', { name: /Esperan tu respuesta/ }).waitFor();
  await p2.getByRole('button', { name: 'Aceptar' }).click();
  await p2.getByRole('dialog').getByRole('button', { name: 'Aceptar' }).click();
  await p2.getByText('Has aceptado el cambio').waitFor();
  await p2.context().close();

  // 3. la administración aprueba
  const p3 = await nuevaPagina();
  await entrar(p3, 'admin@demo.es');
  await p3.getByRole('link', { name: /Cambios/ }).first().click();
  await p3.getByRole('heading', { name: /Pendientes de aprobación/ }).waitFor();
  await captura(p3, '04-cambios-admin');
  await p3.getByRole('button', { name: 'Aprobar' }).click();
  await p3.getByRole('dialog').getByRole('button', { name: 'Aprobar y aplicar' }).click();
  await p3.getByText('Cambio aprobado: las guardias se han actualizado.').waitFor();
  await p3.context().close();
});

test('administración crea, edita y elimina una guardia desde el calendario', async () => {
  const p = await nuevaPagina();
  await entrar(p, 'admin@demo.es');
  await p.getByRole('heading', { name: 'Calendario de guardias' }).waitFor();
  await captura(p, '05-calendario-admin');
  await p.getByRole('button', { name: 'Nueva guardia' }).click();
  const d = p.getByRole('dialog');
  await d.getByLabel('Profesional').selectOption({ label: 'Rosa Díaz Moreno — Celador' });
  await d.getByLabel('Fecha de inicio').fill('2027-01-20');
  await d.getByLabel('Tipo de guardia').selectOption({ label: 'Día 12 h (08:00, 12 h)' });
  await d.getByLabel('Notas').fill('=HYPERLINK("http://x")');
  await d.getByText(/Horario:/).waitFor();
  await captura(p, '06-nueva-guardia');
  await d.getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.getByText('Guardia creada.').waitFor();

  // Navegar a enero de 2027 y abrir la guardia
  await p.getByRole('button', { name: 'Siguiente', exact: false }).or(p.locator('.fc-next-button')).first().click();
  await p.locator('.fc-event[title^="Rosa Díaz Moreno · Día 12 h · mié 20 ene 2027"]').first().click();
  await p.getByRole('dialog').getByText('=HYPERLINK("http://x")').waitFor();
  await p.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
  await p.getByRole('dialog').getByLabel('Tipo de guardia').selectOption({ label: 'Noche 12 h (20:00, 12 h)' });
  await p.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.getByText('Guardia actualizada.').waitFor();
  await p.locator('.fc-event[title^="Rosa Díaz Moreno · Noche 12 h · mié 20 ene 2027"]').first().click();
  await p.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Eliminar' }).click();
  await p.getByText('Guardia eliminada.').waitFor();
  await p.context().close();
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
  await p.locator('.nav-inferior').getByRole('link', { name: /Cambios/ }).click();
  await p.getByRole('button', { name: 'Proponer cambio' }).click();
  await p.getByRole('dialog').waitFor();
  await captura(p, '11-movil-propuesta');
  await p.context().close();
});

test('sin errores de consola ni violaciones de CSP', () => {
  assert.deepEqual(erroresConsola.filter((e) => !/Failed to load resource: the server responded with a status of 40[14]/.test(e)), []);
});
