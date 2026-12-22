/**
 * Utilidades comunes: errores, validación, fechas y correo.
 */

function errorApp_(codigo, mensaje) {
  var e = new Error(mensaje);
  e.esApp = true;
  e.codigo = codigo;
  return e;
}

// ---------- validación ----------

function texto_(v, nombre, max, requerido) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string' && typeof v !== 'number') throw errorApp_('DATOS', 'Campo no válido: ' + nombre + '.');
  v = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (requerido && !v) throw errorApp_('DATOS', 'El campo "' + nombre + '" es obligatorio.');
  if (v.length > max) throw errorApp_('DATOS', 'El campo "' + nombre + '" es demasiado largo (máx. ' + max + ').');
  return v;
}

function email_(v) {
  v = texto_(v, 'correo', 254, true).toLowerCase();
  if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(v)) throw errorApp_('DATOS', 'Correo electrónico no válido.');
  return v;
}

function id_(v, nombre) {
  if (typeof v !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) {
    throw errorApp_('DATOS', 'Identificador no válido: ' + (nombre || 'id') + '.');
  }
  return v;
}

function fecha_(v, nombre) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw errorApp_('DATOS', 'Fecha no válida: ' + (nombre || 'fecha') + '.');
  var p = v.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  if (d.getUTCFullYear() !== p[0] || d.getUTCMonth() !== p[1] - 1 || d.getUTCDate() !== p[2] || p[0] < 2000 || p[0] > 2100) {
    throw errorApp_('DATOS', 'Fecha no válida: ' + (nombre || 'fecha') + '.');
  }
  return v;
}

function hora_(v) {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw errorApp_('DATOS', 'Hora no válida (HH:MM).');
  return v;
}

/** true si v es una cadena que es clave PROPIA del objeto (evita 'toString', '__proto__'…). */
function claveDe_(obj, v) {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(obj, v);
}

function booleano_(v) {
  return v === true || v === 'true' || v === '1' || v === 1;
}

// ---------- fechas como texto local "YYYY-MM-DDTHH:mm" ----------

/** Suma horas a una fecha-hora local sin depender de la zona horaria del servidor. */
function sumarHoras_(fechaHora, horas) {
  var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(fechaHora);
  var ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + horas * 3600 * 1000;
  return new Date(ms).toISOString().substring(0, 16);
}

function sumarDias_(fecha, dias) {
  return sumarHoras_(fecha + 'T00:00', dias * 24).substring(0, 10);
}

function diasEntre_(desde, hasta) {
  return Math.round((Date.parse(hasta + 'T00:00:00Z') - Date.parse(desde + 'T00:00:00Z')) / 86400000);
}

function ahoraLocal_() {
  return Utilities.formatDate(new Date(), APP.ZONA_HORARIA, "yyyy-MM-dd'T'HH:mm");
}

function formatoLegible_(fechaHora) {
  // "2026-03-05T08:00" -> "05/03/2026 08:00"
  return fechaHora.substring(8, 10) + '/' + fechaHora.substring(5, 7) + '/' + fechaHora.substring(0, 4) + ' ' + fechaHora.substring(11, 16);
}

// ---------- correo ----------

function escHtml_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function botonCorreo_(url, texto) {
  return '<p style="margin:24px 0"><a href="' + escHtml_(url) + '" style="background:#0f766e;color:#ffffff;' +
    'padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">' +
    escHtml_(texto) + '</a></p><p style="font-size:12px;color:#64748b">Si el botón no funciona, copia este enlace en tu navegador:<br>' +
    escHtml_(url) + '</p>';
}

/** Envía un correo. Si falla, lo registra en auditoría pero no rompe la operación. */
function enviarCorreo_(destino, asunto, cuerpoHtml, copiaOculta) {
  var centro = config_('NOMBRE_CENTRO', 'Gestor de guardias');
  var html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a;max-width:560px">' +
    cuerpoHtml + '<hr style="border:none;border-top:1px solid #e2e8f0;margin-top:24px">' +
    '<p style="font-size:12px;color:#64748b">' + escHtml_(centro) + ' · Mensaje automático, no respondas a este correo.</p></div>';
  try {
    var msg = { to: destino, subject: '[' + centro + '] ' + asunto, htmlBody: html, name: centro };
    // Google limita los destinatarios por mensaje (50 en cuentas gratuitas): se envía por lotes
    var ocultos = copiaOculta || [];
    for (var i = 0; i === 0 || i < ocultos.length; i += APP.MAX_COPIA_OCULTA) {
      if (ocultos.length) msg.bcc = ocultos.slice(i, i + APP.MAX_COPIA_OCULTA).join(',');
      MailApp.sendEmail(msg);
    }
    return true;
  } catch (e) {
    auditar_('', 'correo_fallido', { asunto: asunto, error: String(e && e.message || e).substring(0, 200) });
    return false;
  }
}
