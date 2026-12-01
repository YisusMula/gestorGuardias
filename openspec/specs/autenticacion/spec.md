# Especificación: Autenticación

## Propósito

Define cómo los profesionales se identifican, cómo se gestionan sus sesiones y cómo recuperan o cambian su contraseña.
Toda la autenticación y autorización se resuelve en el backend; la hoja de cálculo nunca se comparte.

## Requisitos

### Requisito: Inicio de sesión con email o número de colegiado

El sistema DEBE permitir iniciar sesión (`auth.login`) con el email o con el número de colegiado, junto con la contraseña.

#### Escenario: Inicio de sesión con número de colegiado

- **DADO** un usuario activo con número de colegiado `12345`
- **CUANDO** envía como identificador ` 12345 ` (sin `@`) y su contraseña correcta
- **ENTONCES** el sistema normaliza el identificador (sin espacios, en mayúsculas, sin bordes) y devuelve un token de sesión

#### Escenario: Inicio de sesión con email

- **DADO** un usuario activo con email `ana@ejemplo.es`
- **CUANDO** envía ese email y su contraseña correcta
- **ENTONCES** el sistema devuelve un token de sesión

### Requisito: La contraseña nunca viaja en claro

El cliente DEBE enviar solo el derivado `PBKDF2-SHA256(contraseña, sal_global, 150 000 it.)` y el servidor DEBE guardar `HMAC-SHA256(pepper, sal_usuario + ":" + derivado)`.

#### Escenario: Envío del derivado

- **DADO** un usuario que introduce su contraseña en la web
- **CUANDO** el navegador envía el inicio de sesión
- **ENTONCES** el cuerpo de la petición contiene el derivado PBKDF2 y nunca la contraseña en texto plano

#### Escenario: Almacenamiento seguro

- **DADO** una contraseña establecida por un usuario
- **CUANDO** el servidor la guarda
- **ENTONCES** almacena únicamente el HMAC con el *pepper*, y el *pepper* reside en *Script Properties* y nunca en la hoja

### Requisito: Longitud mínima de contraseña

La contraseña DEBE tener al menos 10 caracteres, validado en el cliente.

#### Escenario: Contraseña demasiado corta

- **DADO** un formulario de alta o cambio de contraseña
- **CUANDO** el usuario introduce una contraseña de 9 caracteres
- **ENTONCES** el cliente impide enviarla e indica la longitud mínima

### Requisito: Error genérico de credenciales

El sistema DEBE responder "Credenciales incorrectas" sin revelar si el usuario existe, si la contraseña es errónea o si la cuenta está inactiva.

#### Escenario: Usuario inexistente

- **DADO** un identificador que no corresponde a ningún usuario
- **CUANDO** se intenta iniciar sesión
- **ENTONCES** el sistema responde "Credenciales incorrectas"

#### Escenario: Contraseña incorrecta o usuario inactivo

- **DADO** un usuario existente con contraseña errónea, o un usuario desactivado
- **CUANDO** se intenta iniciar sesión
- **ENTONCES** el sistema responde exactamente el mismo mensaje "Credenciales incorrectas"

### Requisito: Bloqueo por intentos fallidos

El sistema DEBE bloquear un identificador durante 15 minutos tras 5 intentos fallidos de inicio de sesión.

#### Escenario: Quinto intento fallido

- **DADO** un identificador con 4 intentos fallidos consecutivos
- **CUANDO** se produce un quinto intento fallido
- **ENTONCES** el identificador queda bloqueado 15 minutos y se responde "Demasiados intentos, espera 15 minutos"

#### Escenario: Intento durante el bloqueo

- **DADO** un identificador bloqueado
- **CUANDO** se intenta iniciar sesión dentro de la ventana de bloqueo
- **ENTONCES** el sistema responde "Demasiados intentos, espera 15 minutos" aunque la contraseña sea correcta

### Requisito: Caducidad de sesiones

El token de sesión DEBE caducar a los 14 días sin uso y, en cualquier caso, a los 30 días desde su creación.

#### Escenario: Caducidad por inactividad

- **DADO** una sesión sin actividad durante 14 días
- **CUANDO** el cliente envía una petición con su token
- **ENTONCES** el sistema rechaza el token

#### Escenario: Caducidad máxima

- **DADO** una sesión activa creada hace 30 días
- **CUANDO** el cliente envía una petición con su token
- **ENTONCES** el sistema rechaza el token aunque haya actividad reciente

### Requisito: Seguridad del token de sesión

El token DEBE ser aleatorio de 244 bits y el sistema NO DEBE guardar el token en claro, sino solo su SHA-256.

#### Escenario: Token almacenado como hash

- **DADO** una sesión recién creada
- **CUANDO** se inspecciona la hoja `Sesiones`
- **ENTONCES** aparece el SHA-256 del token y no el token

### Requisito: Cierre de sesión y revocación

El sistema DEBE revocar sesiones en el cierre de sesión, en la desactivación de un usuario y en el cambio de contraseña.

#### Escenario: Cierre de sesión

- **DADO** una sesión activa
- **CUANDO** el usuario ejecuta `auth.logout`
- **ENTONCES** el token queda revocado y ya no es válido

#### Escenario: Desactivación de usuario

- **DADO** un usuario con varias sesiones activas
- **CUANDO** un administrador lo desactiva
- **ENTONCES** todas sus sesiones quedan revocadas

#### Escenario: Cambio de contraseña

- **DADO** un usuario con sesiones activas en varios dispositivos
- **CUANDO** cambia su contraseña
- **ENTONCES** las demás sesiones quedan revocadas

### Requisito: Recuperación de contraseña sin enumeración

El sistema DEBE responder siempre "Si los datos existen, recibirás un correo" a `auth.solicitarRecuperacion`, y DEBE limitar el envío a 3 correos por hora y por identificador.

#### Escenario: Solicitud para un identificador existente

- **DADO** un usuario existente
- **CUANDO** solicita la recuperación de contraseña
- **ENTONCES** recibe un correo con un enlace de un solo uso válido 60 minutos

#### Escenario: Solicitud para un identificador inexistente

- **DADO** un identificador que no existe
- **CUANDO** se solicita la recuperación
- **ENTONCES** la respuesta es idéntica a la de un identificador existente y no se envía ningún correo

#### Escenario: Límite de envíos

- **DADO** un identificador que ya ha recibido 3 correos de recuperación en la última hora
- **CUANDO** se solicita una nueva recuperación
- **ENTONCES** no se envía otro correo y la respuesta sigue siendo genérica

### Requisito: Invitación de nuevos usuarios

El enlace de invitación para establecer la contraseña de un nuevo usuario DEBE ser válido 72 horas.

#### Escenario: Uso de la invitación dentro de plazo

- **DADO** un usuario recién dado de alta con invitación enviada hace 48 horas
- **CUANDO** abre el enlace y define su contraseña
- **ENTONCES** la contraseña queda establecida

### Requisito: Restablecimiento con token

El sistema DEBE aceptar `auth.restablecer` solo con tokens vigentes, no usados y dentro de plazo; el token viaja en el fragmento `#` de la URL y solo se guarda su hash.

#### Escenario: Token caducado

- **DADO** un enlace de recuperación con más de 60 minutos de antigüedad
- **CUANDO** el usuario intenta restablecer la contraseña
- **ENTONCES** el sistema responde "Enlace no válido o caducado"

#### Escenario: Token ya utilizado

- **DADO** un enlace de recuperación ya empleado
- **CUANDO** se vuelve a usar
- **ENTONCES** el sistema responde "Enlace no válido o caducado"

### Requisito: Cambio de contraseña

El usuario autenticado DEBE poder cambiar su contraseña con `auth.cambiarPassword` aportando la contraseña actual.

#### Escenario: Cambio correcto

- **DADO** un usuario autenticado que conoce su contraseña actual
- **CUANDO** indica la contraseña actual y una nueva de al menos 10 caracteres
- **ENTONCES** la contraseña se actualiza y las demás sesiones quedan revocadas

#### Escenario: Contraseña actual incorrecta

- **DADO** un usuario autenticado
- **CUANDO** indica una contraseña actual errónea
- **ENTONCES** el cambio se rechaza y no se modifica la contraseña

### Requisito: Auditoría de accesos

El sistema DEBE registrar en `Auditoria` los inicios de sesión y los cambios de contraseña.

#### Escenario: Registro de inicio de sesión

- **DADO** un inicio de sesión correcto
- **CUANDO** se completa la autenticación
- **ENTONCES** se añade una entrada en `Auditoria`
