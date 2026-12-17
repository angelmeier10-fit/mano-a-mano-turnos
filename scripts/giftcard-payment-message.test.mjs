import { test } from "node:test";
import assert from "node:assert/strict";
import { giftCardPaymentMessage, formatPrice } from "../shared/helpers.js";

const gc = { buyerName: "Laura", toName: "Sofía", serviceName: "Descontracturante", servicePrice: 30000 };
const biz = { transferHolder: "Angel Meier", transferAlias: "mano.a.mano" };
const svc = { price: 30000, paymentLink: "https://mpago.la/abc" };

test("mensaje completo con alias y link", () => {
  assert.equal(giftCardPaymentMessage(gc, biz, svc), [
    `Hola Laura! Para activar la gift card de Descontracturante para Sofía falta el pago de ${formatPrice(30000)}.`,
    "Podés transferir a:",
    "Angel Meier",
    "Alias / CVU: mano.a.mano",
    "O pagar acá: https://mpago.la/abc",
    "Cuando lo hagas, mandame el comprobante por acá. ¡Gracias!",
  ].join("\n"));
});

test("solo link", () => {
  const m = giftCardPaymentMessage(gc, { transferHolder: "Angel Meier" }, svc);
  assert.match(m, /\nPodés pagar acá: https:\/\/mpago\.la\/abc\n/);
  assert.doesNotMatch(m, /transferir|Alias/);
});

test("no ofrece el link si el precio del servicio cambió", () => {
  assert.doesNotMatch(giftCardPaymentMessage(gc, biz, { ...svc, price: 35000 }), /mpago/);
});

test("sin datos de pago ni servicio no deja renglones vacíos", () => {
  const m = giftCardPaymentMessage(gc, {}, undefined);
  assert.equal(m.split("\n").length, 2);
  assert.doesNotMatch(m, /[{}]|undefined/);
});

test("usa la plantilla editada", () => {
  assert.equal(
    giftCardPaymentMessage(gc, { ...biz, msgPagoGiftCard: "{nombre}: {monto} por {servicio} ({para})" }, svc),
    `Laura: ${formatPrice(30000)} por Descontracturante (Sofía)`,
  );
});
