# Gestor de guardias

Aplicación web **gratuita** para que el personal de un centro de salud consulte sus guardias y proponga cambios con sus compañeros, y para que la administración las gestione.

Usa **Google Sheets** como base de datos, **Google Apps Script** como servidor y **GitHub Pages** como alojamiento. Se instala en el móvil como una aplicación (PWA).

---

## Funciones

- **Calendario tipo Google** con vista por mes, semana y lista; festivos resaltados.
- **Roles**:
  - **Profesional**: ve sus guardias y su cómputo de horas, propone permutas y comunica incidencias.
  - **Administración (supervisión)**: además planifica cuadrantes, crea, edita y borra guardias, aprueba permutas, cubre incidencias y gestiona el personal, los festivos, las ampliaciones de horas y las exenciones.
  - **Superadministrador**: además gestiona administradores, tipos de guardia y consulta la auditoría.
- **Acceso** con correo o número de colegiado y contraseña, y **recuperación de contraseña** por correo.
- **Cumplimiento de la Instrucción 1-2027 de Atención Continuada** (Departamento de Salud de Elda), comprobado en el servidor:
  - Horarios: laborables de 15:00 a 08:00 (17 h); sábados, domingos y festivos de 08:00 a 08:00 (24 h).
  - Límites: personal de EAP 425 h/año (ampliable a 850 h); contratos de AC 2.297 h/año y 136–210 h/mes.
  - Descanso obligatorio tras cada guardia.
  - Aviso y autorización expresa si coinciden dos profesionales del mismo EAP y categoría.
  - Cambios solo por **permuta** de guardias de igual duración, aceptada por el compañero y aprobada por la supervisión.
  - **Incidencias** sobrevenidas con búsqueda de sustituto válido, ordenada por equidad.
  - Residentes (MIR/EIR) siempre supervisados; exención por edad.
  - **Cuadrantes** en borrador o definitivos, con generación automática de la propuesta.
  - **Cómputo** de horas y libranzas por trimestre (detalle en `openspec/changes/normativa-ac-elda/proposal.md`).
- **Notificaciones por correo** de cada paso.
- **Instalable** en Android e iOS, con consulta de guardias sin conexión, y **adaptada** a móvil, tableta y ordenador.

---

## Arquitectura

```
 Navegador / móvil
        │
        ▼
 web/  (GitHub Pages)  ──── HTTPS (JSON) ────▶  backend/  (Apps Script, Web App)
                                                     │
                                                     ▼
                                          Google Sheets (privada)
```

Carpetas del proyecto:

| Carpeta     | Contenido                                                                 |
|-------------|---------------------------------------------------------------------------|
| `backend/`  | Código del servidor (`.gs`) y manifiesto. Se copia a Apps Script.         |
| `web/`      | La aplicación (HTML, CSS, JavaScript, iconos). Se publica en GitHub Pages. |
| `dev/`      | Servidor local de desarrollo con datos de demostración (`npm run dev`).   |
| `tests/`    | Pruebas unitarias del backend (`npm test`).                               |
| `e2e/`      | Pruebas de navegador con Playwright (`npm run test:e2e`).                 |
| `openspec/` | Especificaciones del proyecto (diseño y requisitos).                      |

---

## Instalación (unos 20 minutos)

Necesitas una **cuenta de Google** (será la "dueña" del sistema y enviará los correos) y una **cuenta de GitHub**.

### Paso 1: Crear la hoja de cálculo

1. Entra en [sheets.new](https://sheets.new) con la cuenta de Google que quieras usar como dueña del sistema.
2. Ponle un nombre, por ejemplo: `Gestor de guardias - Centro`.
3. **No la compartas con nadie.** La hoja solo debe ser accesible para su dueño. El acceso de las personas se controla desde la propia aplicación.

### Paso 2: Copiar el backend (código del servidor)

1. En la hoja, ve al menú **Extensiones → Apps Script**. Se abre el editor de código.
2. Crea **un archivo por cada archivo de `backend/`** con el mismo nombre (sin la extensión `.gs` en el editor):
   `Api`, `Auth`, `Cambios`, `Config`, `Db`, `Guardias`, `Importacion`, `Normativa`, `Setup`, `Usuarios`, `Util`.
   - Para crear un archivo: botón **+** junto a *Archivos* → **Script**.
   - Copia el contenido de cada archivo `backend/*.gs` y pégalo en el correspondiente.
3. Borra el contenido del archivo `Código.gs` que trae por defecto (o elimínalo).
4. Activa el manifiesto:
   1. Haz clic en el engranaje **Configuración del proyecto**.
   2. Marca la casilla **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
   3. Vuelve a **Editor**, abre `appsscript.json` y reemplaza su contenido por el de `backend/appsscript.json`.

> **Alternativa avanzada:** si sabes usar la herramienta de línea de comandos `clasp`, puedes subir los archivos `backend/` con `clasp push` en lugar de copiarlos a mano.

### Paso 3: Configurar e instalar

1. En el editor, abre `Setup` (el archivo `Setup.gs`). Al principio hay un bloque `SETUP`. Rellénalo:

   ```javascript
   var SETUP = {
     NOMBRE_CENTRO: 'Centro de Salud La Pradera',       // nombre que aparece en la aplicación
     URL_WEB: 'https://TU-USUARIO.github.io/gestorGuardias/', // la dirección del paso 5
     EMAIL_SA: 'tu-correo@gmail.com',                    // tu correo: aquí llegará la invitación
     NOMBRE_SA: 'Juan',                                  // tu nombre
     CATEGORIA_SA: 'Medicina'                            // tu categoría profesional
   };
   ```

   > `URL_WEB` puedes dejarla provisionalmente y cambiarla más tarde en la pestaña **Config** de la hoja.
   > `EMAIL_SA` **debe** ser tu correo real: el texto `@ejemplo.com` provoca un error a propósito.

2. En la barra superior, en el desplegable de funciones, elige **`instalar`** y pulsa **Ejecutar**.
3. **Autoriza los permisos** la primera vez:
   1. Aparece *"Autorización necesaria"*: pulsa **Revisar permisos** y elige tu cuenta.
   2. Aparecerá *"Google no ha verificado esta aplicación"*. Es normal: el script es tuyo y solo lo ejecutas tú.
   3. Pulsa **Configuración avanzada** → **Ir a Gestor de guardias (no seguro)** → **Permitir**.
4. Cuando termine, el script:
   - crea las pestañas de la hoja (`Usuarios`, `Guardias`, `TiposGuardia`, `Cambios`, `Config`, etc.);
   - crea los tipos de guardia del reglamento (Laborable 17 h de 15:00 a 08:00 y Festivo 24 h de 08:00 a 08:00), los festivos nacionales del año actual y el siguiente, y las reglas por defecto;
   - genera una **clave secreta (PEPPER)** en las *Propiedades del script*;
   - crea tu cuenta de **superadministrador** y te envía un **correo de invitación**.

   > **Importante sobre la clave PEPPER:** es la clave que protege las contraseñas. **Nunca la borres ni la compartas.** Si se pierde, todas las contraseñas dejarán de valer y habrá que restablecerlas.
   >
   > Si el correo no llega, abre **Ejecuciones** (menú de la izquierda) y busca en el registro el enlace de invitación (válido 72 horas). No lo compartas con nadie.

   Puedes volver a ejecutar `instalar` sin riesgo: no borra datos ni cambia la clave PEPPER existente.

### Paso 4: Publicar la API

La API es la parte que recibe las peticiones de la web.

1. Pulsa **Implementar → Nueva implementación**.
2. En el icono de engranaje, elige el tipo **Aplicación web**.
3. Configura:
   - **Descripción**: por ejemplo, `Versión 1`.
   - **Ejecutar como**: **Yo**.
   - **Quién tiene acceso**: **Cualquier usuario**.

   > Parece arriesgado, pero es necesario: la aplicación tiene su **propio sistema de inicio de sesión**. La hoja de cálculo sigue siendo privada; lo único público es la dirección de la API, que no permite ver los datos sin iniciar sesión.

4. Pulsa **Implementar**, autoriza si te lo pide y **copia la URL** de la aplicación web. Termina en `/exec`.

> **Muy importante para futuras actualizaciones:** cuando cambies el código, **no** crees una implementación nueva. Usa **Implementar → Gestionar implementaciones → editar (lápiz) → Nueva versión → Implementar**. Así la URL no cambia y la web sigue funcionando.

### Paso 5: Publicar la web en GitHub Pages

1. Pon la URL que copiaste en el paso 4 en el archivo `web/js/config.js`:

   ```javascript
   export const API_URL = 'https://script.google.com/macros/s/XXXX/exec';
   ```

2. Sube el proyecto a tu repositorio de GitHub, rama **`main`**.
3. En el repositorio, ve a **Settings → Pages**. En **Source** elige **GitHub Actions**.
4. Espera a que termine el flujo **Publicar web** en la pestaña **Actions**. Ejecuta antes las pruebas del backend y, si pasan, publica la carpeta `web/`.
5. La dirección final será `https://TU-USUARIO.github.io/gestorGuardias/`. Esa es la URL que debe ir en `URL_WEB` (paso 3).

> **Nota:** en la cuenta gratuita de GitHub, GitHub Pages exige que el repositorio sea **público**. El código no contiene secretos: la clave PEPPER está en Apps Script y la API está protegida por el inicio de sesión.

### Paso 6: Primer acceso

1. Abre el correo de invitación y pulsa el enlace.
2. Elige una contraseña de **al menos 10 caracteres**.
3. Inicia sesión con tu correo.
4. Ve a **Personal** y da de alta a las personas de tu centro. Cada una recibirá su propia invitación por correo.
5. Crea las guardias desde el calendario (ver [Uso diario](#uso-diario)).

---

## Instalar en el móvil

La aplicación se puede añadir a la pantalla de inicio como si fuera una app.

**Android (Chrome)**

1. Abre la dirección de la aplicación en Chrome.
2. Pulsa el menú **⋮** (tres puntos).
3. Elige **Instalar aplicación** (o **Añadir a pantalla de inicio**).

**iPhone / iPad (Safari)**

1. Abre la dirección de la aplicación en **Safari** (en Chrome de iOS no funciona).
2. Pulsa el botón **Compartir** (cuadrado con una flecha hacia arriba).
3. Elige **Añadir a pantalla de inicio**.

---

## Uso diario

### Planificar un cuadrante (administración)

1. En **Planificación → Cuadrantes**, crea el periodo (por ejemplo febrero–junio, con fecha límite el 15 de noviembre).
2. Pulsa **Generar propuesta**: para cada día y categoría se asigna a quien cumple todas las reglas y lleva menos carga. Los turnos que nadie puede cubrir se listan aparte.
3. Revisa y ajusta en el **Calendario**. Mientras el periodo está en borrador, el personal ve sus guardias como *provisionales*.
4. Pulsa **Publicar definitivo**: se avisa a todo el personal por correo y, desde ese momento, los cambios solo pueden hacerse por permuta.

### Proponer una permuta (profesional)

1. En **Mis guardias**, pulsa la guardia y elige **Proponer permuta**, o entra en **Permutas → Proponer permuta**.
2. Elige el compañero de tu categoría y una de sus guardias. Solo se ofrecen las de la misma duración, para no alterar el cómputo horario.
3. El compañero recibe un correo y **acepta o rechaza**.
4. Si la acepta, la **supervisión** debe **aprobarla**. El sistema vuelve a comprobar límites, descansos y coincidencias de EAP; si hay una coincidencia, solo se puede aprobar indicando la autorización del Jefe de Zona.

Puedes cancelar tus propuestas mientras estén pendientes. Nadie puede aprobar una permuta en la que participa.

### Comunicar una incidencia (profesional)

Si no puedes hacer una guardia por una causa justificada (incapacidad temporal, ingreso, familiar u otra acreditada), púlsala y elige **Comunicar incidencia**. La supervisión recibe un correo. No escribas diagnósticos: solo se registra la causa.

### Cubrir una incidencia (administración)

En **Permutas → Incidencias por cubrir**, pulsa **Buscar sustituto**. Solo aparecen las personas que pueden hacer la guardia cumpliendo el reglamento, ordenadas de menor a mayor carga. Pulsa **Asignar**.

### Crear guardias a mano (administración)

1. En el **Calendario**, pulsa sobre el día. El tipo de guardia se ajusta solo según sea laborable o festivo.
2. Elige al profesional y pulsa **Guardar**, o **Guardar y añadir otra**.
3. Si la guardia incumple alguna regla, se explica el motivo y no se guarda.

### Importar un cuadrante desde PDF o JSON (administración)

En **Planificación → Importar cuadrante** se cargan de golpe las guardias de cada persona. Hay dos opciones, sin ninguna API de pago:

1. **PDF del cuadrante**: el PDF se lee **en tu propio navegador** con [pdf.js](https://mozilla.github.io/pdf.js/) y el archivo no se envía a ningún sitio. Funciona con PDFs generados por ordenador (exportados desde Excel, Word o un programa de gestión) y reconoce tres formatos:
   - **Listado por días**: cada fila con su fecha, o «Lunes 3», y las personas de guardia.
   - **Tabla persona × día**: nombres a la izquierda, días 1…31 arriba y una marca en cada guardia («G», «X», «24»…). Las marcas de libranza, vacaciones o permiso («L», «V», «P»…) se desmarcan solas, y puedes elegir qué marcas cuentan.
   - **Calendario mensual**: casillas por día con los nombres dentro. Admite nombres abreviados («L. García»).
   El mes se detecta del título («CUADRANTE ABRIL 2027»); si no aparece, lo eliges tú. Solo se reconocen nombres del personal dado de alta, por nombre y apellidos, iniciales o nº de colegiado.
2. **JSON de un chat de IA**, para PDFs escaneados o formatos poco habituales. Pulsa **Ver instrucciones para el chat**, copia el texto, pégalo en el chat de IA junto al PDF y pega aquí el JSON que te devuelva. El formato es:

   ```json
   { "guardias": [ { "fecha": "2027-04-01", "persona": "García Pérez, Luis", "colegiado": "", "categoria": "Medicina", "notas": "" } ] }
   ```

   > **Protección de datos:** el cuadrante contiene datos personales del personal. Antes de subirlo a un chat de IA externo, confirma que tu organización lo permite (o usa la herramienta de IA corporativa). La opción de PDF no tiene este problema.

En los dos casos, después:

- **Revisas** lo detectado. Puedes asignar a mano los nombres que no se hayan reconocido y elegir las marcas.
- Pulsas **Comprobar con el reglamento**. El servidor valida cada guardia (horario según el día, descansos, límites de horas, exenciones, residentes y coincidencias de EAP) y te dice cuáles son nuevas, cuáles ya existían y cuáles no son válidas, y por qué.
- Si marcas **Sustituir las guardias existentes**, se eliminan las del rango y las categorías elegidos que no estén en el archivo. Así el PDF actualiza las guardias de cada persona.
- Pulsas **Importar**. Solo se guardan las válidas. Importar dos veces el mismo archivo no duplica nada, y todo queda en la auditoría.

Para probarlo, en `dev/ejemplos/` hay tres PDFs de ejemplo, uno por formato. Se generan con `node dev/ejemplos/generar-cuadrantes.js AAAA-MM`.

### Consultar el cómputo

En **Cómputo**, cada profesional ve sus horas del año frente a su límite, sus guardias por trimestre y las libranzas generadas. La administración ve la tabla de todo el personal.

---

## Seguridad

Resumen de las medidas de seguridad (detalle en `openspec/project.md`):

- **Contraseñas**: nunca viajan ni se guardan en texto claro. El navegador las transforma con PBKDF2-SHA256 (150 000 iteraciones) y el servidor guarda un HMAC con la clave PEPPER. Mínimo 10 caracteres.
- **Sesiones con caducidad**: la sesión caduca a los 14 días sin uso (30 como máximo). Al cerrar sesión o desactivar a una persona, sus sesiones se revocan.
- **Protección contra intentos repetidos**: tras 5 intentos fallidos (sumando correo y número de colegiado), el acceso de esa cuenta se bloquea 15 minutos. Las recuperaciones están limitadas a 3 correos por hora y persona, y las peticiones anónimas a 120 por minuto en total.
- **Cambios de cuenta**: si se cambia el correo de una persona o se desactiva, se cierran sus sesiones y se anulan sus enlaces pendientes.
- **Protección anti-iframe**: la web se niega a funcionar dentro de otra página (*clickjacking*).
- **Sin revelar cuentas**: el inicio de sesión y la recuperación dan mensajes genéricos, así que nadie puede averiguar qué personas tienen cuenta.
- **Enlaces de un solo uso**: los enlaces de recuperación caducan a los 60 minutos y las invitaciones a las 72 horas. Solo se guarda su huella (hash).
- **Mínima exposición de datos**: cada persona solo ve sus guardias y los nombres de sus compañeros de categoría. Nunca ve el correo ni el número de colegiado de los demás.
- **Auditoría**: se registran los inicios de sesión, los cambios de contraseña y toda modificación de datos.
- **Hoja privada**: la hoja de cálculo solo la ve su dueño.

### Recomendaciones

- **No compartas la hoja de cálculo** ni la URL de la clave PEPPER.
- Usa una **cuenta de Google con verificación en dos pasos**.
- **No edites a mano** las columnas `passHash` y `passSalt` de la pestaña `Usuarios`.
- Haz **copias de seguridad** periódicas: en la hoja, **Archivo → Hacer una copia**.
- **Protección de datos (RGPD)**: los datos son de personal (nombre, correo, número de colegiado). Informa al personal de para qué se usan y qué datos se guardan.
- **No introduzcas datos de pacientes** en la aplicación.

### Emergencia: el superadministrador ha perdido el acceso

1. Entra en el editor de Apps Script (**Extensiones → Apps Script**).
2. En el desplegable de funciones, elige **`enlaceRecuperacionSuperadmin`** y pulsa **Ejecutar**.
3. Abre **Ejecuciones** y copia el enlace que aparece en el registro. Es válido 60 minutos. **No lo compartas.**

---

## Límites

- **Correos al día** (cuotas de Google):
  - Cuenta gratuita de Gmail: unos **100** correos al día.
  - Google Workspace: unos **1 500** correos al día.
- **Velocidad**: cada operación tarda aproximadamente **1–2 segundos**.
- **Tamaño**: está pensada para **decenas de usuarios** (30–50 profesionales).
- **Ataques de denegación de servicio**: un tercero que conozca la URL de la API puede bloquear temporalmente el acceso de una persona (5 intentos fallidos) o gastar la cuota de correos con solicitudes de recuperación. Es un límite asumido de la solución gratuita; la auditoría permite detectarlo.
- **Cerrar sesión sin conexión**: borra los datos del dispositivo, pero la sesión del servidor sigue válida hasta que caduque. Si pierdes el móvil, cambia tu contraseña: eso cierra todas tus sesiones.

---

## Desarrollo

Requisitos: **Node.js 22** o superior.

```bash
npm run dev        # servidor local en http://localhost:8080 con datos de demostración
npm test           # pruebas del backend
npm run test:e2e   # pruebas en navegador con Playwright (requiere tener playwright instalado)
CAPTURAS=1 npm run test:e2e   # además guarda capturas de pantalla en ./capturas
```

Con `npm run dev` puedes probar la aplicación sin tocar Google:

- Abre `http://localhost:8080`.
- Usuarios de demostración: `sa@demo.es` (superadministrador), `admin@demo.es`, `medico1@demo.es` (colegiado 280811111), `enfermera1@demo.es`, etc.
- Contraseña común: `demo-guardias-2026`.
- Los correos que la aplicación enviaría se pueden ver en `http://localhost:8080/dev/correos`.

El proyecto sigue una metodología **spec-driven**: los requisitos de cada funcionalidad están en `openspec/specs/`. Antes de cambiar una funcionalidad, revisa su especificación.

---

### Demo sin servidor

`npm run demo` genera en `demo-build/` una versión autónoma: la web más el backend real ejecutándose en el navegador con datos de ejemplo, que se reinician al recargar. Incluye un panel «Demo» para entrar como cualquier usuario, ver los correos enviados y probar la importación con los PDFs de ejemplo. Sirve para enseñar la aplicación; nunca la uses con datos reales.

## Configuración

Pestaña **Config** de la hoja de cálculo (el valor vacío usa el valor por defecto):

| Clave | Por defecto | Qué controla |
|---|---|---|
| `NOMBRE_CENTRO`, `URL_WEB` | — | Nombre mostrado y dirección de la web (para los enlaces de los correos) |
| `CATEGORIAS` | Medicina, Enfermería, Celador, TES | Categorías profesionales (separadas por comas) |
| `CENTROS` | (vacío) | **EAP / Zonas Básicas** separados por comas. Rellénalo: sirve para detectar coincidencias del mismo EAP |
| `DESCANSO_HORAS` | 24 | Horas mínimas entre dos guardias de la misma persona |
| `PERMITIR_CESIONES` | no | Si `si`, además de permutas se permiten cesiones |
| `PERMUTA_MISMA_DURACION` | si | Las permutas deben ser entre guardias de igual duración |
| `EVITAR_COINCIDENCIA_CENTRO` | si | Exigir autorización si coinciden dos del mismo EAP y categoría |
| `LIMITE_EAP` / `LIMITE_EAP_AMPLIADO` | 425 / 850 | Horas anuales del personal de EAP |
| `LIMITE_AC_ANUAL` / `AC_MIN_MES` / `AC_MAX_MES` | 2297 / 136 / 210 | Contratos de Atención Continuada |
| `GUARDIAS_TRIMESTRE_LIBRANZA` / `FESTIVOS_LIBRANZA_ANUAL` | 7 / 6 | Libranzas (Cap. IV) |

Desde la web, la administración gestiona en **Planificación** los cuadrantes, los festivos (añade los autonómicos y locales; los nacionales se cargan con un botón), las ampliaciones de horas y las exenciones. El superadministrador edita los tipos de guardia en **Ajustes**.

Al dar de alta a cada persona indica su **tipo de personal**: *Personal de EAP*, *Contrato de Atención Continuada*, *Residente (MIR/EIR)* o *No realiza guardias* (por ejemplo, el propio superadministrador), y su **centro**.

## Actualizar

Cuando cambie el código:

1. **Backend**: copia los archivos `backend/*.gs` que hayan cambiado al editor de Apps Script. Después, ve a **Implementar → Gestionar implementaciones → editar → Nueva versión → Implementar**. La URL no cambia.
2. **Web**: sube los cambios de `web/` a la rama `main` de GitHub. El flujo **Publicar web** los publica automáticamente.

---

### Actualizar desde la versión 1.0 (antes de la Instrucción 1-2027)

1. Copia todos los archivos `.gs` (hay uno nuevo: `Normativa.gs`) y crea una nueva versión de la implementación.
2. Ejecuta **`instalar()`** otra vez: añade las columnas y pestañas nuevas (`Festivos`, `Limites`, `Periodos`, `Incidencias`) y las claves de configuración, sin borrar datos.
3. En **Ajustes**, desactiva los tipos de guardia antiguos (12 h) y crea los del reglamento si no existen: *Laborable 17 h* (15:00, 17 h, días laborables) y *Festivo 24 h* (08:00, 24 h, sábados, domingos y festivos).
4. En **Personal**, indica el tipo de personal y el centro de cada persona; rellena `CENTROS` en la pestaña Config.

## Licencia

Este proyecto se distribuye bajo licencia **MIT**.

La biblioteca de calendario **FullCalendar** (MIT) está incluida en `web/vendor/`.
