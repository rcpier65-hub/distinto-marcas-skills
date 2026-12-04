# Datos de pago del equipo en RH

Cada integrante activo registra y edita su Yape, Interbank o BCP desde `/mis-recibos` → «Datos para recibir mi pago». La misma sección está disponible en el aviso obligatorio del RH. Puede guardar una, varias o ninguna opción y elegir la preferida. No se vuelve requisito para subir el RH.

Datos: titular, celular Yape, cuenta bancaria y/o CCI, moneda de la cuenta y opción preferida. Los números son texto para conservar ceros iniciales. Se valida formato, no titularidad ni existencia de la cuenta bancaria. No se solicita clave, PIN ni tarjeta.

Pedro y Nayeli, mediante el permiso de Finanzas existente, consultan «Datos para pagar» en cada RH. El acceso es de solo lectura: únicamente el integrante edita sus propios datos. La consulta carga los datos actuales, sin modificar el recibo histórico. El estado Pagado sigue dependiendo del abono registrado por administración.

API privada GET/PUT `/api/finanzas/datos-pago`, sesión activa y validación de origen. GET con `memberId` distinto exige administrador financiero; PUT solo admite el miembro autenticado. Respuestas sin caché, esquema estricto, control de versión y bloqueo transaccional evitan que dos ventanas sobrescriban cambios silenciosamente. Auditoría conserva autor, versión y métodos modificados; no duplica números.

Migración aditiva `20261204190000_rh_datos_pago.sql`: tabla `finance_member_payment_profiles`, RLS activado, sin acceso directo para anon/authenticated. Independiente de `finance_accounts` y del libro de movimientos; guardar datos no crea cuentas de agencia ni movimientos, no envía dinero ni mensajes.

Validación: `node scripts/test-payment-profile.mjs`, TypeScript, lint afectado, compilación Next. `test-payment-profile-live.cjs` usa usuarios efímeros propios, comprueba permisos, RLS, origen, actualización, conflictos y no creación de movimientos. `QA_KEEP=1` conserva exclusivamente fixtures QA para la prueba visual; `--cleanup` los retira. Nunca iniciar sesión como Ailyn u otro integrante real para estas pruebas.
