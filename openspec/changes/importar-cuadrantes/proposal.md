# Cambio: importar cuadrantes desde PDF o JSON

## Por qué

La administración recibe el cuadrante oficial en PDF y quiere actualizar con él las guardias de cada persona,
sin teclearlas una a una y sin usar ninguna API de pago.

## Qué cambia

- **Lectura local del PDF** (`web/js/lector-pdf.js`): pdf.js 4.10 (compilación *legacy*, incluida en
  `web/vendor/pdfjs/`) extrae el texto con sus coordenadas en el navegador. Con `isEvalSupported: false` y la CSP
  sin `unsafe-eval`, el PDF no puede ejecutar código. Se reconstruyen las líneas y se detecta el formato por página:
  - *matriz*: fila de cabecera con 14 o más días consecutivos (admite el paso de un mes a otro), etiqueta a la
    izquierda y marcas en las columnas de los días;
  - *calendario*: números de día agrupados en 5–7 columnas, que crecen hacia abajo (admite días del mes anterior y
    del siguiente). Las casillas se localizan por la fila de días de la semana o, si no la hay, se supone el número
    arriba a la izquierda;
  - *lista*: fecha completa, «3 de abril», «lunes 3» o «3» al principio de la fila; las filas sin fecha heredan la anterior.
- **Identificación de personas** (`web/js/importacion.js`): nombre y apellidos en cualquier orden, iniciales,
  primer apellido (si es único), nº de colegiado y correo. Los nombres no identificados se asignan a mano.
- **JSON de un chat de IA**: instrucciones listas para copiar, con advertencia de protección de datos. Se toleran
  bloques ```json y texto alrededor. Las entradas marcadas como «DUDA:» se resaltan.
- **Servidor** (`backend/Importacion.gs`, acción `guardias.importar`, solo administración):
  - `modo: 'simular' | 'aplicar'`, hasta 3000 filas y cuerpo de hasta 400 KB (solo en esta acción);
  - tipo de guardia deducido del día (Cap. II); cada fila se evalúa con el motor del reglamento por orden de fecha,
    el personal de plantilla antes que los residentes, teniendo en cuenta las filas ya aceptadas del mismo archivo;
  - `sustituir: {desde, hasta, categorias}`: elimina las guardias del rango que no están en el archivo (anulando sus
    permutas pendientes e incidencias abiertas); las idénticas se conservan, de modo que reimportar es idempotente;
  - coincidencias de EAP solo con `autorizarExcepcion` y motivo; aviso opcional por correo (un solo envío en copia oculta);
  - escritura en bloque (`insertarVarios`, `eliminarVarios`) y una entrada de auditoría.

## Pruebas

- `tests/backend-importacion.test.js` (46 pruebas).
- E2E: importación de un PDF de tipo matriz (incluye reimportación idempotente) y de un JSON con un nombre asignado a mano.
- Los tres formatos y sus variantes difíciles se han probado con PDFs generados (`dev/ejemplos/generar-cuadrantes.js`).
