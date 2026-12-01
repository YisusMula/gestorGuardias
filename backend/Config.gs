/**
 * Gestor de Guardias — Configuración global del backend.
 * Este archivo no contiene secretos: el "pepper" de contraseñas se guarda en Script Properties.
 */

var APP = {
  VERSION: '1.0.0',
  ZONA_HORARIA: 'Europe/Madrid',

  // Sesiones
  SESION_INACTIVIDAD_MS: 14 * 24 * 3600 * 1000,
  SESION_MAX_MS: 30 * 24 * 3600 * 1000,
  SESION_REFRESCO_MS: 3600 * 1000,

  // Protección frente a fuerza bruta
  MAX_INTENTOS_LOGIN: 5,
  BLOQUEO_LOGIN_S: 15 * 60,
  MAX_RECUPERACIONES_HORA: 3,

  // Enlaces de un solo uso
  RECUPERACION_TTL_MS: 60 * 60 * 1000,
  INVITACION_TTL_MS: 72 * 3600 * 1000,

  // Límites de entrada
  MAX_CUERPO_BYTES: 20000,
  MAX_RANGO_DIAS: 400,
  MAX_NOTAS: 500,

  ROLES: ['usuario', 'admin', 'sa'],
  CATEGORIAS_POR_DEFECTO: ['Medicina', 'Enfermería', 'Celador', 'TES'],

  ESTADOS_CAMBIO: {
    PENDIENTE_COMPANERO: 'pendiente_companero',
    PENDIENTE_ADMIN: 'pendiente_admin',
    APROBADO: 'aprobado',
    RECHAZADO: 'rechazado',
    RECHAZADO_COMPANERO: 'rechazado_companero',
    CANCELADO: 'cancelado',
    ANULADO: 'anulado'
  },

  HOJAS: {
    Usuarios: ['id', 'email', 'colegiado', 'nombre', 'apellidos', 'categoria', 'rol', 'activo',
      'passSalt', 'passHash', 'creado', 'actualizado', 'ultimoAcceso'],
    Sesiones: ['tokenHash', 'userId', 'creado', 'ultimoUso'],
    Tokens: ['tokenHash', 'userId', 'tipo', 'expira', 'usado'],
    Guardias: ['id', 'userId', 'fecha', 'tipoId', 'inicio', 'fin', 'notas', 'creadoPor', 'creado', 'actualizado'],
    TiposGuardia: ['id', 'nombre', 'horaInicio', 'duracionHoras', 'color', 'categorias', 'activo'],
    Cambios: ['id', 'tipo', 'solicitanteId', 'guardiaOrigenId', 'destinatarioId', 'guardiaDestinoId',
      'motivo', 'estado', 'creado', 'respondidoEn', 'resueltoPor', 'resueltoEn', 'comentario'],
    Auditoria: ['fecha', 'userId', 'accion', 'detalle'],
    Config: ['clave', 'valor']
  }
};

/** Valor de la pestaña Config (texto), o el valor por defecto. */
function config_(clave, porDefecto) {
  var filas = tabla_('Config').todas();
  for (var i = 0; i < filas.length; i++) {
    if (filas[i].clave === clave) return filas[i].valor;
  }
  return porDefecto === undefined ? '' : porDefecto;
}

function categorias_() {
  var txt = config_('CATEGORIAS', '');
  var lista = txt ? txt.split(',').map(function (s) { return s.trim(); }).filter(String) : [];
  return lista.length ? lista : APP.CATEGORIAS_POR_DEFECTO.slice();
}
