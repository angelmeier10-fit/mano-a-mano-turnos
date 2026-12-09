# Seña, gift card en pendientes, avisos y faltas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Darle a la profesional la información para decidir sobre cada turno pendiente (gift card, seña, hora de reserva), avisarle cuando un cliente cancela o reprograma, y mostrarle quiénes cancelan o faltan.

**Architecture:** Toda la lógica decidible va como funciones puras en `shared/helpers.js`, con tests `node --test`. La UI de agenda-app y reservas-app solo las usa. Los avisos reutilizan el patrón de `listenIncomingPendingAppointments` (listener desde `sessionStart` y `new Notification`). No hay servidor ni cambios en las reglas de Firestore: `appointmentHistory` ya es legible por el dueño.

**Tech Stack:** React + Vite, Firebase Firestore, node:test.

**Spec:** `docs/superpowers/specs/2026-12-09-sena-giftcard-avisos-design.md`

## Global Constraints

- Textos de UI en español rioplatense, sin emojis nuevos (se pueden mantener los existentes 🎁 📦).
- Colores de la paleta existente (acento `#B5654A`, verde `#6E7F5C`, ámbar pendiente `#C9973A`, rojo cancelado `#A6483A`).
- No hay plazo de seña ni liberación automática.
- Los avisos solo funcionan con la agenda abierta (sin push).
- Antes de crear una función, verificar que no exista en `shared/`.
- Cada test nuevo va en `scripts/pendientes.test.mjs`, y ese archivo se agrega al script `test:unit` de `package.json`.

## Review Focus

1. Turnos viejos sin `clientId`: la regla de cliente nuevo y la lista de faltas tienen que usar `clientPhone` como alternativa, no tratar a todos como un mismo cliente "undefined".
2. Turnos con gift card o combo: no deben mostrar "Sin seña" porque ya están pagos.
3. El día exacto de vencimiento de la gift card tiene que poder reservarse (`<=`, no `<`).
4. Al abrir la agenda no tiene que avisar cancelaciones viejas: solo eventos con `happenedAt > sessionStart`.
5. Turnos sin `createdAt`: no mostrar la línea "Reservó el …" ni romper.

---

### Task 1: Gift card visible en pendientes y hora de reserva

**Files:**
- Modify: `shared/helpers.js` (agregar funciones)
- Create: `scripts/pendientes.test.mjs`
- Modify: `package.json` (`test:unit` incluye `scripts/pendientes.test.mjs`)
- Modify: `agenda-app/src/App.jsx` (listener ~líneas 112-120 y banner ~238-250)
- Modify: `agenda-app/src/Header.jsx` (ítem de la lista de pendientes, ~líneas 107-112)
- Modify: `agenda-app/src/AgendaComponents.jsx` (etiqueta de la línea ~538 y encabezado de `ApptFormModal`)

**Interfaces:**
- Produces: `isGiftCardAppt(appt) -> boolean`, `formatBookedAt(ms: number|undefined) -> string` (`""` si no hay valor)

- [ ] **Step 1: Write the failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { isGiftCardAppt, formatBookedAt } from "../shared/helpers.js";

test("gift card se detecta antes de confirmar (solo giftCardCode)", () => {
  assert.equal(isGiftCardAppt({ giftCardCode: "ABC123", status: "pendiente" }), true);
  assert.equal(isGiftCardAppt({ paidByGiftCard: true, giftCardCode: "ABC123" }), true);
  assert.equal(isGiftCardAppt({ status: "pendiente" }), false);
});

test("hora de reserva: día/mes y hora con ceros", () => {
  assert.equal(formatBookedAt(new Date(2026, 11, 7, 22, 4).getTime()), "7/12 22:04");
  assert.equal(formatBookedAt(undefined), "");
});
```

- [ ] **Step 2: Run** `node --test scripts/pendientes.test.mjs`. Expected: FAIL (exports inexistentes).
- [ ] **Step 3: Implement** both helpers in `shared/helpers.js`.
- [ ] **Step 4: Run** `node --test scripts/pendientes.test.mjs`. Expected: PASS.
- [ ] **Step 5: UI**
  - Reemplazar `a.paidByGiftCard` por `isGiftCardAppt(a)` en la etiqueta de `AgendaComponents.jsx:538`.
  - En la lista de pendientes de `Header.jsx`, agregar " · Gift card" a la línea de fecha cuando aplique, y debajo la línea `Reservó el ${formatBookedAt(appt.createdAt)}` si no está vacía.
  - En `App.jsx`, guardar `giftCard: isGiftCardAppt(a)` en `apptNotifs`. Con eso el banner dice `Nuevo turno (gift card): …` y el `body` de la `Notification` empieza con `Gift card · ` cuando aplica.
  - En `ApptFormModal`, cuando `initial` existe, mostrar arriba "Reservó el …" (si hay `createdAt`) y la etiqueta Gift card si aplica.
- [ ] **Step 6: Verify** `npm run build:agenda` sin errores.
- [ ] **Step 7: Commit** `feat: mostrar gift card y hora de reserva en turnos pendientes`

### Task 2: Gift card solo reserva hasta su vencimiento

**Files:**
- Modify: `shared/helpers.js`, `scripts/pendientes.test.mjs`
- Modify: `reservas-app/src/ReservarView.jsx` (prop nueva `maxDateKey`, filtro en `availableDates` ~línea 102)
- Modify: `reservas-app/src/GiftCardRedeemView.jsx` (~línea 166: pasar `maxDateKey={gc.expiresAt}`)

**Interfaces:**
- Produces: `datesUpTo(dateKeys: string[], maxDateKey?: string) -> string[]` (sin `maxDateKey` devuelve la lista igual)

- [ ] **Step 1: Failing test**

```js
test("fechas hasta el vencimiento, inclusive", () => {
  const d = ["2026-12-07", "2026-12-08", "2026-12-15"];
  assert.deepEqual(datesUpTo(d, "2026-12-08"), ["2026-12-07", "2026-12-08"]);
  assert.deepEqual(datesUpTo(d, undefined), d);
});
```

- [ ] **Step 2: Run**: FAIL. **Step 3: Implement**. **Step 4: Run**: PASS.
- [ ] **Step 5: UI** Aplicar `datesUpTo` dentro del `useMemo` de `availableDates` (agregar `maxDateKey` a las dependencias). Si queda vacío, se usa el mensaje de "sin fechas" que ya existe.
- [ ] **Step 6: Verify** `npm run build:reservas`.
- [ ] **Step 7: Commit** `feat: con gift card solo se puede reservar hasta su vencimiento`

### Task 3: Seña para clientes nuevos

**Files:**
- Modify: `shared/helpers.js` (`DEFAULT_BUSINESS_INFO.msgSena` y helpers), `scripts/pendientes.test.mjs`
- Modify: `agenda-app/src/ClientesServiciosViews.jsx` (`ServiciosView`: campo editable `msgSena` junto a `msgConfirmacion`, ~líneas 926-940 y ~1209)
- Modify: `agenda-app/src/AgendaComponents.jsx` (`ApptFormModal`: botones; lista de la agenda: etiqueta)
- Modify: `agenda-app/src/Header.jsx` (etiqueta "Sin seña" en pendientes; `App.jsx` le pasa `appointments` o el flag ya calculado)

**Interfaces:**
- Consumes: `isGiftCardAppt` (Task 1)
- Produces:
  - `depositApplies(appt) -> boolean`: sin gift card y sin `comboId`/`paidByCombo` (aplica a todos los demás, nuevos o no).
  - `needsDeposit(appt) -> boolean`: `depositApplies`, `status === "pendiente"` y sin `depositPaid`.
  - `defaultDepositAmount(appt) -> number`: 50% de `price - discount`, redondeado a entero (0 si no hay precio).
  - `fillMessage(template, vars: {nombre, servicio, fecha, hora}) -> string`: reemplaza cada `{clave}`.
  - Campos del turno: `depositPaid: true`, `depositAmount: number`.

Texto por defecto de `msgSena` (exacto): `Hola {nombre}! Para confirmar tu turno de {servicio} el {fecha} a las {hora} hs te pido una seña. Cuando la transfieras, mandame el comprobante por acá. ¡Gracias!`

- [ ] **Step 1: Failing tests**

```js
test("necesita seña: pendiente, sin pagar, sin gift card ni combo", () => {
  const p = { clientId: "c1", status: "pendiente" };
  assert.equal(needsDeposit(p), true);
  assert.equal(needsDeposit({ ...p, depositPaid: true }), false);
  assert.equal(needsDeposit({ ...p, giftCardCode: "X" }), false);
  assert.equal(needsDeposit({ ...p, comboId: "k" }), false);
  assert.equal(needsDeposit({ ...p, paidByCombo: true }), false);
  assert.equal(needsDeposit({ ...p, status: "confirmado" }), false);
  assert.equal(depositApplies({ status: "confirmado" }), true);
});
test("seña por defecto: 50% del precio con descuento", () => {
  assert.equal(defaultDepositAmount({ price: 40000, discount: 0 }), 20000);
  assert.equal(defaultDepositAmount({ price: 45000, discount: 5000 }), 20000);
  assert.equal(defaultDepositAmount({ price: 30001 }), 15001);
  assert.equal(defaultDepositAmount({}), 0);
});
test("mensaje de seña sin plazo", () => {
  const m = fillMessage(DEFAULT_BUSINESS_INFO.msgSena, { nombre: "Ana", servicio: "Cuerpo completo", fecha: "lunes 15", hora: "18:00" });
  assert.ok(m.startsWith("Hola Ana! Para confirmar tu turno de Cuerpo completo el lunes 15 a las 18:00 hs"));
  assert.ok(!/antes de|se libera|se pierde/i.test(m));
});
```

- [ ] **Step 2: Run**: FAIL. **Step 3: Implement**. **Step 4: Run**: PASS.
- [ ] **Step 5: UI**
  - En `ApptFormModal`, si el turno existe y `depositApplies(initial)` da true, mostrar una sección "Seña":
    - Etiqueta ámbar "Sin seña" mientras no esté pagada.
    - Botón "Pedir seña": abre `wa.me` con `fillMessage(businessInfo.msgSena || DEFAULT_BUSINESS_INFO.msgSena, …)`, igual que `whatsappLink()`.
    - Campo "Monto de la seña", que arranca en `initial.depositAmount ?? defaultDepositAmount(initial)`.
    - Botón "Seña pagada": actualiza el turno con `depositPaid: true, depositAmount`, usando el camino de actualización que ya usa el modal. Se puede editar el monto después.
  - Si `initial.depositPaid`, etiqueta verde "Seña $X".
  - Mostrar la misma etiqueta "Sin seña" en la lista de la agenda (junto a Gift Card/Combo) y en la campanita.
  - Agregar el campo editable "Mensaje para pedir seña" en `ServiciosView`.
- [ ] **Step 6: Verify** `npm run build:agenda`, y `npm run test:rules` si el update del turno pasa por una regla distinta de la del dueño.
- [ ] **Step 7: Commit** `feat: pedir y marcar seña en turnos pendientes de clientes nuevos`

### Task 4: Aviso de cancelación y reprogramación

**Files:**
- Modify: `shared/firestoreApi.js` (junto a `listenIncomingPendingAppointments`, ~línea 683)
- Modify: `shared/helpers.js`, `scripts/pendientes.test.mjs`
- Modify: `agenda-app/src/App.jsx` (listener + banner + `Notification`)

**Interfaces:**
- Produces:
  - `listenIncomingClientHistory(sessionStart: number, onNew: (event) => void) -> unsubscribe`: `onSnapshot` de `appointmentHistory` con `where("happenedAt", ">", sessionStart)`. Llama a `onNew` solo en `docChanges` de tipo `added` con `eventType` `cancelado_cliente` o `reprogramado_cliente`.
  - `historyEventNotice(event) -> string`

- [ ] **Step 1: Failing test**

```js
test("texto del aviso", () => {
  assert.equal(historyEventNotice({ eventType: "cancelado_cliente", clientName: "Ana", originalDateKey: "2026-12-15", originalStart: "18:00" }), "Canceló: Ana · 15/12 18:00");
  assert.equal(historyEventNotice({ eventType: "reprogramado_cliente", clientName: "Ana", originalDateKey: "2026-12-15", originalStart: "18:00", newDateKey: "2026-12-18", newStart: "17:00" }), "Reprogramó: Ana · 15/12 18:00 → 18/12 17:00");
});
```

- [ ] **Step 2: Run**: FAIL. **Step 3: Implement**. **Step 4: Run**: PASS.
- [ ] **Step 5: UI** En `App.jsx`:
  - Agregar el estado `historyNotifs`, la suscripción en el mismo `useEffect` (con su unsubscribe en el cleanup) y una `new Notification("Turno cancelado" | "Turno reprogramado", { body: historyEventNotice(e) })`.
  - El banner va con el estilo de `apptNotifs`. Para el cancelado usar el fondo `#A6483A`. Al tocarlo se cierra y se abre Clientes.
- [ ] **Step 6: Verify**
  - `npm run build:agenda`.
  - Prueba manual: con la agenda abierta, cancelar un turno desde reservas-app y ver que aparecen el banner y la notificación.
  - Recargar la agenda y confirmar que no vuelve a avisar.
- [ ] **Step 7: Commit** `feat: avisar cuando un cliente cancela o reprograma`

### Task 5: Apartado "Cancelaciones y faltas"

**Files:**
- Modify: `shared/firestoreApi.js` (junto a `getAppointmentHistory`, ~línea 495)
- Modify: `shared/helpers.js`, `scripts/pendientes.test.mjs`
- Modify: `agenda-app/src/ClientesServiciosViews.jsx` (`ClientesView`)

**Interfaces:**
- Produces:
  - `getAllAppointmentHistory() -> Promise<event[]>`: todos los docs de `appointmentHistory`. Si hay error, devuelve `[]` y lo registra con `console.error`, igual que `getAppointmentHistory`.
  - `cancellationsAndNoShows(history, appointments) -> Array<{ key, clientId, clientName, cancellations: {dateKey,start}[], noShows: {dateKey,start}[], total }>`:
    - Agrupa por `clientId`, o por `clientPhone` si no hay `clientId`.
    - Cancelaciones: eventos `cancelado_cliente`, con `originalDateKey`/`originalStart`.
    - Faltas: turnos con `status === "ausente"`.
    - Descarta los grupos con total 0 y ordena por `total` de mayor a menor, y por nombre ante empate.

- [ ] **Step 1: Failing test**

```js
test("agrupa cancelaciones y faltas por cliente, más repetidos arriba", () => {
  const history = [
    { eventType: "cancelado_cliente", clientId: "c1", clientName: "Ana", originalDateKey: "2026-11-02", originalStart: "10:00" },
    { eventType: "reprogramado_cliente", clientId: "c1", clientName: "Ana" },
    { eventType: "cancelado_cliente", clientPhone: "11555", clientName: "Beto", originalDateKey: "2026-11-05", originalStart: "12:00" },
  ];
  const appts = [
    { clientId: "c1", clientName: "Ana", status: "ausente", dateKey: "2026-11-20", start: "09:00" },
    { clientId: "c3", clientName: "Caro", status: "completado", dateKey: "2026-11-21", start: "09:00" },
  ];
  const r = cancellationsAndNoShows(history, appts);
  assert.deepEqual(r.map(x => [x.clientName, x.cancellations.length, x.noShows.length]), [["Ana", 1, 1], ["Beto", 1, 0]]);
});
```

- [ ] **Step 2: Run**: FAIL. **Step 3: Implement**. **Step 4: Run**: PASS.
- [ ] **Step 5: UI**
  - En `ClientesView`, agregar un botón/pestaña "Cancelaciones y faltas" junto al buscador. Al abrirlo se llama a `getAllAppointmentHistory()` y se muestra la lista: nombre, "N cancelaciones · M faltas" y las fechas (`formatDateShort`).
  - Al tocar un cliente se abre su ficha (`setSelected` con el cliente de `clients` que coincida por id o teléfono).
  - Si la lista está vacía: "Nadie canceló ni faltó todavía."
- [ ] **Step 6: Verify** `npm run test:unit` y `npm run build:agenda`.
- [ ] **Step 7: Commit** `feat: apartado de cancelaciones y faltas en Clientes`

### Cierre

- [ ] `npm run test:unit`, `npm run build`, y prueba manual en el celular de los 6 puntos del spec.
