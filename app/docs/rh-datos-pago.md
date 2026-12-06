# Datos de pago del equipo en RH

## Acceso directo al registrar un pago · 6 de diciembre de 2026

Producción `d92c943` (commit `d92c9433`), sobre `e88dffb` y documentación posterior. Rama `codex/finanzas-avisos-privados`. El formulario «Registrar pago realizado», abierto desde Gastos y equipo o desde RH, carga automáticamente el perfil privado del miembro vinculado a la obligación de tipo gasto. Muestra banco, titular, moneda, cuenta y CCI, con botones de copia existentes. Los datos se consultan al abrir y pueden refrescarse sin perder el importe escrito. No altera permisos ni envía dinero; los cobros y obligaciones sin miembro no cargan cuentas del equipo.

Por instrucción explícita de Pedro se registraron Interbank y BCP en soles para Ailyn, con los números y CCI proporcionados por él. Perfil previamente vacío, versión 1; auditoría `paymentProfileAdmin` atribuida a Pedro y vinculada a Ailyn, sin números en la auditoría. No se abrió sesión de Ailyn, no se cambió su contraseña y no se registró un pago. Los números permanecen en la tabla privada; no incluirlos en Git ni en documentación. Ambos pagos pendientes existentes ya estaban vinculados correctamente a su miembro.

Build local, TypeScript, lint afectado, validación del modelo y permisos API aprobados. Chrome móvil/escritorio en candidato y producción: abrir pago muestra cuentas, las cuatro copias de cuenta/CCI conservan ceros, refrescar conserva importe, cerrar no genera movimientos. Se abrió el pago real de Ailyn del 6-dic en modo consulta y se cotejaron los cuatro valores con su perfil privado; no se guardó el formulario. Sin sesión de integrantes reales. Evidencia y pruebas de interfaz en `output/ailyn-cuentas-dic06/` del workspace principal, usando números ficticios en capturas.

Imagen `distinto-agencia:payment-accounts-d92c943`; respaldo `distinto-agencia:before-payment-accounts-d92c943`. Compose/app.env y las tres redes conservados. Archivos de publicación en `/docker/distinto-agencia/payment-accounts-d92c943`. Datos y contenedor QA retirados al terminar. Revalidar producción antes del siguiente cambio.

Cada integrante activo registra y edita su Yape, Interbank o BCP desde `/mis-recibos` → «Datos para recibir mi pago». La misma sección está disponible en el aviso obligatorio del RH. Puede guardar una, varias o ninguna opción y elegir la preferida. No se vuelve requisito para subir el RH.

Datos: titular, celular Yape, cuenta bancaria y/o CCI, moneda de la cuenta y opción preferida. Los números son texto para conservar ceros iniciales. Se valida formato, no titularidad ni existencia de la cuenta bancaria. No se solicita clave, PIN ni tarjeta.

Pedro y Nayeli, mediante el permiso de Finanzas existente, consultan «Datos para pagar» en cada RH. El acceso es de solo lectura: únicamente el integrante edita sus propios datos. La consulta carga los datos actuales, sin modificar el recibo histórico. El estado Pagado sigue dependiendo del abono registrado por administración.

API privada GET/PUT `/api/finanzas/datos-pago`, sesión activa y validación de origen. GET con `memberId` distinto exige administrador financiero; PUT solo admite el miembro autenticado. Respuestas sin caché, esquema estricto, control de versión y bloqueo transaccional evitan que dos ventanas sobrescriban cambios silenciosamente. Auditoría conserva autor, versión y métodos modificados; no duplica números.

Migración aditiva `20261204190000_rh_datos_pago.sql`: tabla `finance_member_payment_profiles`, RLS activado, sin acceso directo para anon/authenticated. Independiente de `finance_accounts` y del libro de movimientos; guardar datos no crea cuentas de agencia ni movimientos, no envía dinero ni mensajes.

Validación: `node scripts/test-payment-profile.mjs`, TypeScript, lint afectado, compilación Next. `test-payment-profile-live.cjs` usa usuarios efímeros propios, comprueba permisos, RLS, origen, actualización, conflictos y no creación de movimientos. `QA_KEEP=1` conserva exclusivamente fixtures QA para la prueba visual; `--cleanup` los retira. Nunca iniciar sesión como Ailyn u otro integrante real para estas pruebas.

## Verificación del 4 de diciembre de 2026

Candidato `60cb7d0`, basado en producción `b857291`. Compilación, TypeScript, lint afectado, modelo y API aprobados. Chrome real a 390×844 y 1440×1000: lectura, editar, error conservando datos, cancelar, preferencia persistente, recarga, subida de RH y diálogo administrativo solo lectura. Aviso obligatorio conserva bloqueo/desbloqueo y acceso a los datos de pago. Sin errores de página en la prueba del flujo nuevo. Evidencias en `output/rh-datos-pago-dic04/` del workspace; números ficticios y usuarios temporales exclusivamente.

Publicado y verificado en `https://app.distintostudio.com`, `/api/version = 60cb7d0`. Comprobación pública de lectura/guardado, permisos, RH y assets satisfactoria. Usuarios, perfiles, RH, auditoría, contenedor y túnel QA retirados. No se usaron sesiones reales, no se registraron abonos ni se enviaron mensajes. Imagen `distinto-agencia:rh-pago-60cb7d0`, respaldo `distinto-agencia:before-rh-pago-60cb7d0`, fuente y runtime exactos en `/docker/distinto-agencia/rh-pago-60cb7d0`. Compose y app.env idénticos por hash, tres redes conservadas. Los commits posteriores al funcional agregan pruebas y documentación únicamente.
