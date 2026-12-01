# Especificación: Usuarios

## Propósito

Gestiona el personal del centro: alta, edición y consulta de cuentas, con límites de rol según quien opera.
Incluye la consulta de auditoría, reservada al superadministrador.

## Requisitos

### Requisito: Campos de un usuario

Un usuario DEBE tener email (obligatorio y único), nombre, apellidos, categoría (de la lista de `Config.CATEGORIAS`), rol (`usuario`, `admin` o `sa`) y estado activo. El número de colegiado es opcional y, si existe, DEBE ser único.

#### Escenario: Email duplicado

- **DADO** un usuario con email `ana@ejemplo.es`
- **CUANDO** se intenta crear otro usuario con ese mismo email
- **ENTONCES** el sistema rechaza el alta

#### Escenario: Número de colegiado opcional

- **DADO** un alta sin número de colegiado
- **CUANDO** se guarda el usuario
- **ENTONCES** el alta es válida

#### Escenario: Número de colegiado duplicado

- **DADO** un usuario con número de colegiado `12345`
- **CUANDO** se intenta asignar `12345` a otro usuario
- **ENTONCES** el sistema rechaza la operación

### Requisito: Alta de usuarios con invitación

`usuarios.crear` DEBE dar de alta al usuario y enviarle un correo de invitación para establecer su contraseña.

#### Escenario: Alta correcta

- **DADO** un administrador con datos válidos de un nuevo profesional
- **CUANDO** ejecuta `usuarios.crear`
- **ENTONCES** la cuenta se crea y el profesional recibe un correo de invitación

#### Escenario: Reenvío de invitación

- **DADO** un usuario que todavía no ha definido su contraseña
- **CUANDO** se ejecuta `usuarios.reenviarInvitacion`
- **ENTONCES** recibe un nuevo correo de invitación válido 72 horas

### Requisito: Límites de gestión para administradores

Un `admin` DEBE poder crear y editar únicamente usuarios con rol `usuario` y NO DEBE editar cuentas `admin` ni `sa`. El `sa` DEBE poder gestionar cuentas de cualquier rol.

#### Escenario: Admin crea un administrador

- **DADO** un usuario con rol `admin`
- **CUANDO** intenta crear una cuenta con rol `admin`
- **ENTONCES** el sistema rechaza la operación

#### Escenario: Admin edita otro administrador

- **DADO** una cuenta con rol `admin`
- **CUANDO** un `admin` intenta modificarla con `usuarios.actualizar`
- **ENTONCES** el sistema rechaza la operación

#### Escenario: Superadministrador gestiona administradores

- **DADO** un usuario con rol `sa`
- **CUANDO** crea o edita una cuenta con rol `admin`
- **ENTONCES** la operación se completa

### Requisito: Protección de la propia cuenta

Ningún usuario DEBE cambiar su propio rol ni desactivarse a sí mismo.

#### Escenario: Cambio de rol propio

- **DADO** un administrador o superadministrador autenticado
- **CUANDO** intenta modificar su propio rol
- **ENTONCES** el sistema rechaza el cambio

#### Escenario: Autodesactivación

- **DADO** un usuario autenticado
- **CUANDO** intenta marcarse como inactivo
- **ENTONCES** el sistema rechaza el cambio

### Requisito: Listado de usuarios restringido

`usuarios.listar` DEBE estar disponible solo para `admin` y `sa`, y NUNCA DEBE devolver contraseñas, hashes ni sales.

#### Escenario: Usuario sin permiso

- **DADO** un usuario con rol `usuario`
- **CUANDO** invoca `usuarios.listar`
- **ENTONCES** el sistema rechaza la petición

#### Escenario: Respuesta sin credenciales

- **DADO** un administrador autenticado
- **CUANDO** consulta `usuarios.listar`
- **ENTONCES** la respuesta incluye los campos del perfil y ningún dato de credenciales

### Requisito: Modificación de usuarios

`usuarios.actualizar` DEBE aplicar los cambios de datos y estado respetando los límites de rol y de propia cuenta, y DEBE registrar la modificación en `Auditoria`.

#### Escenario: Desactivación de un usuario

- **DADO** un administrador y un profesional activo
- **CUANDO** desactiva al profesional
- **ENTONCES** su estado pasa a inactivo, sus sesiones quedan revocadas y la acción se audita

#### Escenario: Cambio de categoría

- **DADO** un profesional de categoría Enfermería
- **CUANDO** un administrador lo cambia a Celador
- **ENTONCES** la categoría se actualiza y el cambio queda auditado

### Requisito: Consulta de auditoría reservada al superadministrador

`auditoria.listar` DEBE estar disponible únicamente para el rol `sa`.

#### Escenario: Administrador consulta la auditoría

- **DADO** un usuario con rol `admin`
- **CUANDO** invoca `auditoria.listar`
- **ENTONCES** el sistema rechaza la petición

#### Escenario: Superadministrador consulta la auditoría

- **DADO** un usuario con rol `sa`
- **CUANDO** invoca `auditoria.listar`
- **ENTONCES** recibe los registros de auditoría

### Requisito: Creación del superadministrador inicial

El primer `sa` DEBE crearse ejecutando la función de configuración desde el editor de Apps Script.

#### Escenario: Primera puesta en marcha

- **DADO** una hoja `Usuarios` sin superadministradores
- **CUANDO** se ejecuta la función de configuración desde el editor de Apps Script
- **ENTONCES** existe un usuario con rol `sa` y puede iniciar sesión mediante la invitación
