# Gestor de guardias

Aplicación web **gratuita** para que el personal de un centro de salud consulte sus guardias y proponga cambios con sus compañeros, y para que la administración las gestione.

Usa **Google Sheets** como base de datos, **Google Apps Script** como servidor y **GitHub Pages** como alojamiento. Se instala en el móvil como una aplicación (PWA).

---

## Funciones

- **Calendario tipo Google** con vista por mes, semana y lista.
- **Roles**:
  - **Profesional**: ve sus guardias y propone cambios.
  - **Administración**: además crea, edita y borra guardias, aprueba o rechaza cambios y gestiona el personal.
  - **Superadministrador**: además gestiona administradores, tipos de guardia y consulta la auditoría.
- **Acceso** con correo o número de colegiado y contraseña.
- **Recuperación de contraseña** por correo.
- **Cambios de guardia** (cesión o intercambio) con aceptación del compañero y aprobación de la administración.
- **Notificaciones por correo** de cada paso.
- **Instalable** en Android e iOS, con consulta de guardias sin conexión.
- **Adaptada** a móvil, tableta y ordenador.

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
   `Api`, `Auth`, `Cambios`, `Config`, `Db`, `Guardias`, `Setup`, `Usuarios`, `Util`.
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
   - crea los tipos de guardia por defecto (Guardia 24 h, Día 12 h, Noche 12 h);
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

### Proponer un cambio (profesional)

1. Entra en **Mis guardias** y pulsa la guardia que quieres ceder o cambiar.
2. Elige el tipo:
   - **Ceder**: le entregas tu guardia a un compañero de tu misma categoría.
   - **Intercambiar**: cambias tu guardia por una guardia de un compañero.
3. Elige el compañero y envía la propuesta.
4. El compañero recibe un aviso y **acepta o rechaza**.
5. Si lo acepta, la **administración** debe **aprobar** el cambio. Ambos recibís un correo con el resultado.

Puedes cancelar tus propuestas pendientes mientras no hayan sido aprobadas.

### Aceptar o rechazar una propuesta (compañero)

Abre la propuesta recibida y pulsa **Aceptar** o **Rechazar**.

### Aprobar cambios (administración)

Ve a **Cambios**, revisa las propuestas aceptadas por los compañeros y pulsa **Aprobar** o **Rechazar**. Al aprobar, la guardia pasa a la persona indicada.

Nadie puede aprobar un cambio en el que participa: si quien propone es de administración, lo aprueba otra persona de administración o el superadministrador.

### Crear guardias (administración)

1. Ve al **Calendario** y pulsa sobre el día.
2. Elige el **tipo de guardia** (por ejemplo, *Guardia 24 h*) y el profesional.
3. Pulsa **Guardar**, o **Guardar y añadir otra** si quieres seguir creando guardias seguidas.

Para editar o borrar una guardia, púlsala en el calendario.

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

`npm run demo` genera en `demo-build/` una versión autónoma: la web más el backend real ejecutándose en el navegador con datos de ejemplo, que se reinician al recargar. Incluye un panel «Demo» para entrar como cualquier usuario y ver los correos enviados. Sirve para enseñar la aplicación; nunca la uses con datos reales.

## Configuración

La hoja de cálculo tiene estas pestañas principales:

- **Config**: parámetros generales.
  - `NOMBRE_CENTRO`: nombre que aparece en la aplicación.
  - `URL_WEB`: dirección de la web en GitHub Pages.
  - `CATEGORIAS`: lista separada por comas, por ejemplo `Medicina,Enfermería,Celador,TES`.
- **TiposGuardia**: tipos de guardia (nombre, hora de inicio, duración, color y categorías). El superadministrador puede editarlos desde **Ajustes** en la aplicación.
- **Usuarios**: personal y roles. Se gestiona desde **Personal** en la aplicación.
- **Guardias**, **Cambios**, **Sesiones**, **Tokens** y **Auditoría**: datos de funcionamiento. No los edites a mano.

---

## Actualizar

Cuando cambie el código:

1. **Backend**: copia los archivos `backend/*.gs` que hayan cambiado al editor de Apps Script. Después, ve a **Implementar → Gestionar implementaciones → editar → Nueva versión → Implementar**. La URL no cambia.
2. **Web**: sube los cambios de `web/` a la rama `main` de GitHub. El flujo **Publicar web** los publica automáticamente.

---

## Licencia

Este proyecto se distribuye bajo licencia **MIT**.

La biblioteca de calendario **FullCalendar** (MIT) está incluida en `web/vendor/`.
