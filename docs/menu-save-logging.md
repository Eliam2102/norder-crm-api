# Diagnóstico del guardado de menús

Implementación local: requiere publicar API y frontend para activarse en producción.
No requiere migraciones ni modifica la persistencia de planes, ingredientes o pacientes.

## Qué se registra

Las solicitudes POST de creación y PUT de actualización de planes, tanto de pacientes
como de biblioteca, generan eventos JSON en la salida estándar de la API:

- `menu_save_started`: recepción de la solicitud.
- `menu_save_finished`: respuesta terminada, estado HTTP, duración y resultado.
- `menu_save_connection_closed`: conexión cerrada antes de terminar la respuesta;
  el resultado del guardado queda `unknown`, porque la desconexión no prueba rollback.

Cada solicitud recibe `requestId` generado por el servidor, fecha UTC y operación
`create` o `update`. En los rechazos se registra un código técnico permitido (por ejemplo,
`P2028`, `VALIDATION_ERROR`, `DATABASE_UNAVAILABLE` o `HTTP_401`).
El registro comienza antes de CORS, lectura del JSON y autenticación.

No registra cuerpo de solicitud/respuesta, nombres, identificadores de pacientes,
ingredientes, notas, credenciales, cabeceras, mensajes crudos de excepción ni stacks.
La referencia identifica el intento técnico, no a la persona. Los registros de otros
procesos conservan su comportamiento anterior; este cambio no los audita ni redacta.

## Cómo investigar

Solicitar la referencia visible en el aviso y la hora del intento. Buscar esa referencia
en los logs del contenedor API y revisar todos sus eventos. La respuesta de error conserva
`success: false` y añade `requestId` y `errorCode`; también se devuelve `X-Request-Id`.
La interfaz muestra mensajes locales seguros, sin copiar el error crudo del servidor.

Los reintentos automáticos existentes reciben referencias distintas por solicitud.
Si el navegador no recibe respuesta, puede no disponer de referencia: usar la hora y
los eventos de conexión. Una solicitud que nunca llega al servidor no puede aparecer
en estos logs. La conservación depende de los logs de Docker existentes.

## Comprobaciones locales

- Pruebas de logs: éxito, rechazo, sesión, validación, desconexión, exclusión de rutas
  ajenas y ausencia de datos privados en logs y errores.
- Pruebas del aviso: códigos HTTP, referencia válida, red y tiempo de espera.
- Compilación del frontend.

No se ha reproducido el incidente original ni probado el cambio con pacientes reales.
