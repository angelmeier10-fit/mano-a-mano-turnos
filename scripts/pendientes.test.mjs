import test from "node:test";
import assert from "node:assert/strict";
import {
  isGiftCardAppt, formatBookedAt, datesUpTo,
  depositApplies, needsDeposit, defaultDepositAmount, fillMessage, DEFAULT_BUSINESS_INFO,
  historyEventNotice, cancellationsAndNoShows, holdsSlot, STATUS,
} from "../shared/helpers.js";

test("gift card se detecta antes de confirmar (solo giftCardCode)", () => {
  assert.equal(isGiftCardAppt({ giftCardCode: "ABC123", status: "pendiente" }), true);
  assert.equal(isGiftCardAppt({ paidByGiftCard: true, giftCardCode: "ABC123" }), true);
  assert.equal(isGiftCardAppt({ status: "pendiente" }), false);
});

test("hora de reserva: día/mes y hora con ceros", () => {
  assert.equal(formatBookedAt(new Date(2026, 11, 7, 22, 4).getTime()), "7/12 22:04");
  assert.equal(formatBookedAt(undefined), "");
});

test("fechas hasta el vencimiento, inclusive", () => {
  const d = ["2026-12-07", "2026-12-08", "2026-12-15"];
  assert.deepEqual(datesUpTo(d, "2026-12-08"), ["2026-12-07", "2026-12-08"]);
  assert.deepEqual(datesUpTo(d, undefined), d);
});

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

test("texto del aviso", () => {
  assert.equal(historyEventNotice({ eventType: "cancelado_cliente", clientName: "Ana", originalDateKey: "2026-12-15", originalStart: "18:00" }), "Canceló: Ana · 15/12 18:00");
  assert.equal(historyEventNotice({ eventType: "reprogramado_cliente", clientName: "Ana", originalDateKey: "2026-12-15", originalStart: "18:00", newDateKey: "2026-12-18", newStart: "17:00" }), "Reprogramó: Ana · 15/12 18:00 → 18/12 17:00");
});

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

test("la seña viaja en la copia pública del turno (para no perderla al reprogramar)", async () => {
  const { publicApptFields } = await import("../shared/helpers.js");
  assert.deepEqual(publicApptFields({ depositPaid: true, depositAmount: 20000, clientName: "Ana" }), { depositPaid: true, depositAmount: 20000 });
});

test("al reprogramar, sigue pendiente si no pagó seña", async () => {
  const { rescheduledStatus } = await import("../shared/helpers.js");
  assert.equal(rescheduledStatus({ status: "pendiente" }), "pendiente");
  assert.equal(rescheduledStatus({ status: "pendiente", depositPaid: true }), "confirmado");
  assert.equal(rescheduledStatus({ status: "pendiente", giftCardCode: "X" }), "confirmado");
  assert.equal(rescheduledStatus({ status: "confirmado" }), "confirmado");
  assert.equal(rescheduledStatus({}), "confirmado");
});

test("liberado y cancelado no ocupan el horario; el resto sí", () => {
  assert.equal(STATUS.liberado.label, "Liberado");
  assert.equal(holdsSlot("liberado"), false);
  assert.equal(holdsSlot("cancelado"), false);
  for (const s of ["pendiente", "confirmado", "completado", "ausente"]) assert.equal(holdsSlot(s), true);
});

test("editar un turno conserva su precio, salvo que cambie el servicio o el lugar", async () => {
  const { editedApptPrice } = await import("../shared/helpers.js");
  const appt = { serviceId: "s1", locationId: "centro", price: 20000 };
  assert.equal(editedApptPrice(appt, { serviceId: "s1", locationId: "centro" }, 25000), 20000);
  assert.equal(editedApptPrice(appt, { serviceId: "s2", locationId: "centro" }, 25000), 25000);
  assert.equal(editedApptPrice(appt, { serviceId: "s1", locationId: "norte" }, 25000), 25000);
  assert.equal(editedApptPrice({ serviceId: "s1", price: 20000 }, { serviceId: "s1", locationId: null }, 25000), 20000);
  assert.equal(editedApptPrice({ serviceId: "s1" }, { serviceId: "s1", locationId: null }, 25000), 25000);
  assert.equal(editedApptPrice({ ...appt, price: 0, paidByCombo: true }, { serviceId: "s2", locationId: "norte" }, 25000), 0);
});
