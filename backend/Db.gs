/**
 * Capa de acceso a datos sobre Google Sheets.
 * - Cada pestaña es una tabla con cabecera en la fila 1.
 * - Todos los valores se guardan como texto (formato "@").
 * - Los textos que empiezan por = + - @ se escapan con apóstrofo (evita inyección de fórmulas).
 * - Se mantiene una caché por petición que se invalida en cada escritura.
 */

var CACHE_PETICION_ = {};

function reiniciarCachePeticion_() {
  CACHE_PETICION_ = {};
}

function libro_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function hoja_(nombre) {
  var h = libro_().getSheetByName(nombre);
  if (!h) throw new Error('Falta la pestaña "' + nombre + '". Ejecuta instalar().');
  return h;
}

function aTexto_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, APP.ZONA_HORARIA, "yyyy-MM-dd'T'HH:mm");
  }
  return String(v);
}

function escaparCelda_(v) {
  var s = aTexto_(v);
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

/** Si Sheets conservara el apóstrofo de escape en celdas de texto, se elimina al leer. */
function desescaparCelda_(s) {
  return /^'[=+\-@]/.test(s) ? s.substring(1) : s;
}

function tabla_(nombre) {
  var cabecera = APP.HOJAS[nombre];
  if (!cabecera) throw new Error('Tabla desconocida: ' + nombre);

  function cargar() {
    if (CACHE_PETICION_[nombre]) return CACHE_PETICION_[nombre];
    var h = hoja_(nombre);
    var ultima = h.getLastRow();
    var filas = [];
    if (ultima >= 2) {
      var valores = h.getRange(2, 1, ultima - 1, cabecera.length).getValues();
      for (var i = 0; i < valores.length; i++) {
        var o = { _fila: i + 2 };
        var vacia = true;
        for (var c = 0; c < cabecera.length; c++) {
          o[cabecera[c]] = desescaparCelda_(aTexto_(valores[i][c]));
          if (o[cabecera[c]] !== '') vacia = false;
        }
        if (!vacia) filas.push(o);
      }
    }
    CACHE_PETICION_[nombre] = filas;
    return filas;
  }

  function filaValores(obj) {
    return cabecera.map(function (col) { return escaparCelda_(obj[col]); });
  }

  return {
    todas: function () {
      return cargar();
    },
    buscar: function (campo, valor) {
      var filas = cargar();
      for (var i = 0; i < filas.length; i++) if (filas[i][campo] === valor) return filas[i];
      return null;
    },
    filtrar: function (fn) {
      return cargar().filter(fn);
    },
    insertar: function (obj) {
      var h = hoja_(nombre);
      var fila = h.getLastRow() + 1;
      if (fila > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), 50);
      var rango = h.getRange(fila, 1, 1, cabecera.length);
      rango.setNumberFormat('@');
      rango.setValues([filaValores(obj)]);
      delete CACHE_PETICION_[nombre];
      return obj;
    },
    actualizar: function (obj) {
      if (!obj._fila) throw new Error('Fila desconocida');
      var rango = hoja_(nombre).getRange(obj._fila, 1, 1, cabecera.length);
      rango.setNumberFormat('@');
      rango.setValues([filaValores(obj)]);
      delete CACHE_PETICION_[nombre];
      return obj;
    },
    eliminar: function (obj) {
      if (!obj._fila) throw new Error('Fila desconocida');
      hoja_(nombre).deleteRow(obj._fila);
      delete CACHE_PETICION_[nombre];
    },
    /** Inserta muchas filas con una sola escritura. */
    insertarVarios: function (objs) {
      if (!objs.length) return;
      var h = hoja_(nombre);
      var fila = h.getLastRow() + 1;
      var ultima = fila + objs.length - 1;
      if (ultima > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), ultima - h.getMaxRows() + 50);
      var rango = h.getRange(fila, 1, objs.length, cabecera.length);
      rango.setNumberFormat('@');
      rango.setValues(objs.map(filaValores));
      delete CACHE_PETICION_[nombre];
    },
    /** Elimina muchas filas, de abajo arriba y agrupando las consecutivas. */
    eliminarVarios: function (objs) {
      if (!objs.length) return;
      var h = hoja_(nombre);
      var filas = objs.map(function (o) {
        if (!o._fila) throw new Error('Fila desconocida');
        return o._fila;
      }).sort(function (a, b) { return b - a; });
      var i = 0;
      while (i < filas.length) {
        var fin = filas[i], inicio = fin;
        while (i + 1 < filas.length && filas[i + 1] === inicio - 1) { i++; inicio--; }
        h.deleteRows(inicio, fin - inicio + 1);
        i++;
      }
      delete CACHE_PETICION_[nombre];
    },
    /** Sustituye todo el contenido (sin la cabecera) por la lista dada. */
    reescribir: function (objs) {
      var h = hoja_(nombre);
      var ultima = h.getLastRow();
      if (ultima >= 2) h.getRange(2, 1, ultima - 1, cabecera.length).clearContent();
      if (objs.length) {
        if (objs.length + 1 > h.getMaxRows()) h.insertRowsAfter(h.getMaxRows(), objs.length + 1 - h.getMaxRows());
        var rango = h.getRange(2, 1, objs.length, cabecera.length);
        rango.setNumberFormat('@');
        rango.setValues(objs.map(filaValores));
      }
      delete CACHE_PETICION_[nombre];
    }
  };
}

/** Registra una entrada de auditoría. Nunca debe incluir secretos. */
function auditar_(userId, accion, detalle) {
  var txt = detalle ? JSON.stringify(detalle) : '';
  if (txt.length > 1000) txt = txt.substring(0, 1000) + '…';
  var t = tabla_('Auditoria');
  // Evita que la hoja crezca sin límite (p. ej. por intentos de acceso masivos): conserva los 10 000 últimos.
  if (hoja_('Auditoria').getLastRow() > 20000) t.reescribir(t.todas().slice(-10000));
  t.insertar({
    fecha: new Date().toISOString(),
    userId: userId || '',
    accion: accion,
    detalle: txt
  });
}
