/**
 * Gestor de Guardias — Configuración global del backend.
 * Este archivo no contiene secretos: el "pepper" de contraseñas se guarda en Script Properties.
 */

var APP = {
  VERSION: '1.2.1',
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
  MAX_CUERPO_IMPORTACION_BYTES: 400000,
  MAX_FILAS_IMPORTACION: 3000,

  // Destinatarios en copia oculta por mensaje
  MAX_COPIA_OCULTA: 40,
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
      'passSalt', 'passHash', 'creado', 'actualizado', 'ultimoAcceso', 'centro', 'tipoPersonal'],
    Sesiones: ['tokenHash', 'userId', 'creado', 'ultimoUso'],
    Tokens: ['tokenHash', 'userId', 'tipo', 'expira', 'usado'],
    Guardias: ['id', 'userId', 'fecha', 'tipoId', 'inicio', 'fin', 'notas', 'creadoPor', 'creado', 'actualizado', 'excepcion'],
    TiposGuardia: ['id', 'nombre', 'horaInicio', 'duracionHoras', 'color', 'categorias', 'activo', 'dias'],
    Cambios: ['id', 'tipo', 'solicitanteId', 'guardiaOrigenId', 'destinatarioId', 'guardiaDestinoId',
      'motivo', 'estado', 'creado', 'respondidoEn', 'resueltoPor', 'resueltoEn', 'comentario'],
    Auditoria: ['fecha', 'userId', 'accion', 'detalle'],
    Config: ['clave', 'valor'],
    Festivos: ['fecha', 'nombre'],
    Limites: ['userId', 'anio', 'horasMax', 'exento', 'nota'],
    Periodos: ['id', 'nombre', 'desde', 'hasta', 'estado', 'fechaLimite', 'publicadoEn', 'publicadoPor'],
    Incidencias: ['id', 'guardiaId', 'titularId', 'causa', 'detalle', 'estado', 'creado', 'resueltoPor', 'resueltoEn',
      'sustitutoId', 'comentario']
  },

  TIPOS_PERSONAL: {
    eap: 'Personal de EAP',
    ac: 'Contrato de Atención Continuada',
    residente: 'Residente (MIR/EIR)',
    ninguno: 'No realiza guardias'
  },

  CAUSAS_INCIDENCIA: {
    it: 'Incapacidad temporal',
    ingreso: 'Ingreso hospitalario',
    familiar: 'Fallecimiento o enfermedad grave de familiar',
    otra: 'Otra situación debidamente acreditada'
  },

  /** Valores por defecto de las reglas de la Instrucción 1-2027 (modificables en la pestaña Config). */
  REGLAS_POR_DEFECTO: {
    DESCANSO_HORAS: '24',
    PERMITIR_CESIONES: 'no',
    PERMUTA_MISMA_DURACION: 'si',
    EVITAR_COINCIDENCIA_CENTRO: 'si',
    LIMITE_EAP: '425',
    LIMITE_EAP_AMPLIADO: '850',
    LIMITE_AC_ANUAL: '2297',
    AC_MIN_MES: '136',
    AC_MAX_MES: '210',
    GUARDIAS_TRIMESTRE_LIBRANZA: '7',
    FESTIVOS_LIBRANZA_ANUAL: '6'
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

function centros_() {
  var txt = config_('CENTROS', '');
  return txt ? txt.split(',').map(function (s) { return s.trim(); }).filter(String) : [];
}

/** Reglas vigentes (pestaña Config con valores por defecto de la Instrucción 1-2027). */
function reglas_() {
  var d = APP.REGLAS_POR_DEFECTO;
  function valor(k) {
    var v = String(config_(k, d[k])).trim();
    return v === '' ? d[k] : v;
  }
  function num(k) {
    var v = Number(valor(k).replace(',', '.'));
    return isFinite(v) && v >= 0 ? v : Number(d[k]);
  }
  function si(k) {
    var v = valor(k).toLowerCase();
    return v === 'si' || v === 'sí' || v === 'true' || v === '1';
  }
  return {
    descansoHoras: num('DESCANSO_HORAS'),
    permitirCesiones: si('PERMITIR_CESIONES'),
    permutaMismaDuracion: si('PERMUTA_MISMA_DURACION'),
    evitarCoincidenciaCentro: si('EVITAR_COINCIDENCIA_CENTRO'),
    limiteEap: num('LIMITE_EAP'),
    limiteEapAmpliado: num('LIMITE_EAP_AMPLIADO'),
    limiteAcAnual: num('LIMITE_AC_ANUAL'),
    acMinMes: num('AC_MIN_MES'),
    acMaxMes: num('AC_MAX_MES'),
    guardiasTrimestreLibranza: num('GUARDIAS_TRIMESTRE_LIBRANZA'),
    festivosLibranzaAnual: num('FESTIVOS_LIBRANZA_ANUAL')
  };
}
