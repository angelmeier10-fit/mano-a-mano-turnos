# Seña, gift card en pendientes, avisos de cancelación y faltas — diseño

Fecha: 2026-12-09 · Estado: aprobado por Angel

## Por qué
Angel confirma a mano cada turno pendiente. Hoy le falta información para decidir: no ve si el turno viene con gift card, si el cliente nuevo pagó la seña, ni cuándo se hizo la reserva. Tampoco se entera si alguien cancela o reprograma, y no tiene una vista de quiénes cancelan o faltan seguido.

## Objetivos
1. **Seña**
   - Etiqueta "Sin seña" en todos los turnos `pendiente`, salvo gift card y combo (ya están pagos). Es solo informativa.
   - Campo para cargar cuánto pagó de seña; por defecto el 50% del precio del turno (precio menos descuento).
   - Botón "Pedir seña": abre WhatsApp con un texto editable guardado en `businessInfo` (mismo mecanismo que `msgConfirmacion`). El texto por defecto no menciona plazo ni pérdida del turno.
   - Botón "Seña pagada": marca el turno (`depositPaid: true`, `depositAmount`) y cambia la etiqueta.
   - No hay plazo ni liberación automática: Angel decide si confirma o libera.
2. **Gift card visible en pendientes.** Causa raíz: la etiqueta usa `paidByGiftCard`, que se escribe recién al confirmar. Mostrarla también cuando el turno tiene `giftCardCode`: en el aviso de nuevo turno (banner y notificación del navegador), en la lista de pendientes de la campanita y en el turno.
3. **Gift card y vencimiento.** Al reservar con gift card, el calendario de reservas-app solo ofrece fechas `<= expiresAt`. El vencimiento sigue siendo 30 días desde la entrega.
4. **Aviso de cancelación y reprogramación hecha por el cliente** desde reservas-app: banner y notificación del navegador, igual que "Nuevo turno". Por ejemplo: "Canceló: Ana · 15/12 18:00" / "Reprogramó: Ana · 15/12 18:00 → 18/12 17:00".
5. **Apartado "Cancelaciones y faltas"** en Clientes: por cliente, cantidad de cancelaciones (movimientos `cancelado_cliente`) y de faltas (turnos `ausente`) con sus fechas. Los que más se repiten van arriba; al tocar uno se abre la ficha.
6. **Hora de reserva visible:** mostrar cuándo se sacó el turno (`createdAt`), p. ej. "Reservó el 7/12 22:14", en la lista de pendientes y en el detalle del turno.

## Fuera de alcance
- Push con la app cerrada (requiere Cloud Functions y plan Blaze). Los avisos funcionan con la agenda abierta, como los actuales.
- Verificar pagos automáticamente o liberar turnos solos.
- Avisos de cancelaciones o cambios hechos por la propia profesional.

## Enfoque elegido
Todo del lado del cliente, reutilizando los mecanismos existentes: los listeners de `App.jsx` (`listenIncomingPendingAppointments`), los mensajes editables de `businessInfo`, la colección de movimientos y `STATUS.ausente`. Alternativa descartada: Cloud Functions + FCM para push real; es más costosa y Angel no la necesita.

## A definir por quien implementa
- Si el aviso de cancelación escucha los movimientos nuevos o los cambios de estado del turno. Preferir lo que no requiera cambiar reglas; si hay que cambiarlas, agregar casos en `scripts/rules.test.mjs`.
- Nombre exacto del campo de seña y su ubicación en la UI del turno.
- Turnos viejos sin `createdAt`: no mostrar la línea de hora de reserva.
