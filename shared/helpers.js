// shared/helpers.js

export const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const MONTH_NAMES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

export const DEFAULT_SERVICES = [
  { id: "medio-torso", name: "Medio torso", duration: 40, color: "#B5654A", price: 30000, price2: 40000, price3: 60000 },
  { id: "medio-torso-ventosas", name: "Medio torso + ventosas", duration: 40, color: "#8B4226", price: 40000, price2: 60000, price3: 90000 },
  { id: "cuerpo-completo", name: "Cuerpo completo", duration: 60, color: "#6E7F5C", price: 40000, price2: 60000, price3: 90000 },
  { id: "cuerpo-completo-ventosas", name: "Cuerpo completo + ventosas", duration: 60, color: "#4A5A6B", price: 50000, price2: 80000, price3: 120000 },
];

export const DEFAULT_BUSINESS_INFO = {
  name: "Angel Meier — Masoterapia",
  address: "Arata 1967, Don Torcuato",
  addressDetail: "Entre Brasil y Ecuador",
  hoursLabel: "Lunes a viernes de 10 a 20 hs",
  whatsapp: "",
  msgRecordatorio: "Hola {nombre}! Te recuerdo tu turno de {servicio} {cuando} a las {hora} hs en {direccion}. ¡Te espero!",
  msgConfirmacion: "Hola {nombre}! Te confirmo tu turno de {servicio} el {fecha} a las {hora} hs en {direccion}. ¡Te espero!",
  msgSena: "Hola {nombre}! Para confirmar tu turno de {servicio} el {fecha} a las {hora} hs te pido una seña. Cuando la transfieras, mandame el comprobante por acá. ¡Gracias!",
  msgPagoGiftCard: "Hola {nombre}! Para activar la gift card de {servicio} para {para} falta el pago de {monto}.\n{datos_pago}\nCuando lo hagas, mandame el comprobante por acá. ¡Gracias!",
};

export const STATUS = {
  pendiente: { label: "Pendiente", color: "#C9973A" },
  confirmado: { label: "Confirmado", color: "#6E7F5C" },
  completado: { label: "Completado", color: "#2A2622" },
  cancelado: { label: "Cancelado", color: "#A6483A" },
  ausente: { label: "No vino", color: "#B08A3E" },
  liberado: { label: "Liberado", color: "#8A8275" },
};

// Un turno cancelado o liberado (sin seña) deja el horario libre para otra reserva.
export function holdsSlot(status) {
  return status !== "cancelado" && status !== "liberado";
}

export function instagramHandle(value) {
  const path = (value || "").trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "");
  return path.split(/[/?#]/)[0].replace(/^@/, "");
}

// Contacto compartido a la agenda desde la libreta del celular (texto plano o vCard).
const PHONE_RE = /\+?\d[\d\s().-]{5,}\d/;
export function parseSharedContact(title, text) {
  const raw = `${title || ""}\n${text || ""}`;
  const fn = raw.match(/^FN[^:]*:(.+)$/m)?.[1]?.trim();
  const tel = raw.match(/^TEL[^:]*:(.+)$/m)?.[1]?.trim();
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const phone = tel || lines.map(l => l.match(PHONE_RE)?.[0]).find(Boolean) || "";
  const name = fn || lines.find(l => /\p{L}/u.test(l) && !PHONE_RE.test(l)) || "";
  return name || phone ? { name, phone: phone.trim() } : null;
}

export function pad(n) { return n.toString().padStart(2, "0"); }
export function dateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
export function timeToMinutes(t) { const [h,m] = t.split(":").map(Number); return h*60+m; }
export function minutesToTime(min) { return `${pad(Math.floor(min/60))}:${pad(min%60)}`; }
// Cupos que ocupa un turno: el principal y, si el servicio dura más que un cupo, los siguientes.
export function apptSlotIds(appt) {
  return [appt.fromAvailabilityId, ...(appt.extraAvailabilityIds || [])].filter(Boolean);
}

// ---------- Franjas de atención ----------
// Una franja (doc de `availability`) es un horario abierto: { start, end, serviceIds?, busy? }.
// `busy` son los turnos tomados dentro de ella (con el descanso del servicio ya sumado).
// Un cupo viejo con booked:true cuenta como franja ocupada entera.

export function franjaAllowsService(franja, service) {
  return !franja.serviceIds?.length || franja.serviceIds.includes(service.id);
}

// Tramos libres de la franja, en minutos. `closed`: el tramo termina en un turno tomado,
// así que el descanso del servicio tiene que entrar antes (al final de la franja no hace falta).
// `removed` son tramos libres que el profesional quitó (no piden descanso antes).
export function freeRanges(franja) {
  if (franja.booked) return [];
  const end = timeToMinutes(franja.end);
  const toMin = (r, isBusy) => ({ start: timeToMinutes(r.start), end: timeToMinutes(r.end), isBusy });
  const busy = [...(franja.busy || []).map(b => toMin(b, true)), ...(franja.removed || []).map(r => toMin(r, false))]
    .sort((a, b) => a.start - b.start);
  const ranges = [];
  let cursor = timeToMinutes(franja.start);
  for (const b of busy) {
    if (b.start > cursor) ranges.push({ start: cursor, end: Math.min(b.start, end), closed: b.isBusy && b.start < end });
    cursor = Math.max(cursor, b.end);
    if (cursor >= end) break;
  }
  if (cursor < end) ranges.push({ start: cursor, end, closed: false });
  return ranges.filter(r => r.end > r.start);
}

// Cambio para quitar un tramo libre de una franja que tiene turnos: si está en una punta
// se achica la franja; si está entre dos turnos se anota en `removed`.
export function cutFreeRange(franja, start, end) {
  if (start === franja.start) return { start: end };
  if (end === franja.end) return { end: start };
  return { removed: [...(franja.removed || []), { start, end }] };
}

function rangeFits(range, start, service) {
  const needed = service.duration + (range.closed ? service.restMinutes || 0 : 0);
  return start >= range.start && start + needed <= range.end;
}

// Horarios que se le ofrecen a un servicio, uno detrás del otro dentro de cada tramo libre.
// Cada resultado es la franja con start/end del turno.
export function startTimes(franjas, service) {
  const step = service.duration + (service.restMinutes || 0);
  const result = [];
  franjas.filter(f => franjaAllowsService(f, service)).forEach(franja => {
    freeRanges(franja).forEach(range => {
      for (let t = range.start; rangeFits(range, t, service); t += step) {
        result.push({ ...franja, start: minutesToTime(t), end: minutesToTime(t + service.duration) });
      }
    });
  });
  return result.sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
}

export function fitsInFranja(franja, start, service) {
  const t = timeToMinutes(start);
  return franjaAllowsService(franja, service) && freeRanges(franja).some(r => rangeFits(r, t, service));
}

// Lo que ocupa un turno dentro de una franja: su horario más el descanso del servicio.
export function busyEntry(apptId, start, end, service) {
  return { start, end: minutesToTime(timeToMinutes(end) + (service?.restMinutes || 0)), apptId };
}

// Cambio que libera un turno de una franja: lo saca de `busy`, o destraba un cupo viejo
// reservado entero. null si no hay nada que liberar.
export function releaseFranja(franja, apptId) {
  if (franja.busy?.some(b => b.apptId === apptId)) return { busy: franja.busy.filter(b => b.apptId !== apptId) };
  if (franja.booked) return { booked: false };
  return null;
}

// Franjas que se pisan con un horario (sin contar cupos viejos reservados enteros):
// las que ocupa un turno cargado desde la agenda.
export function slotsCoveringRange(slots, start, end) {
  const s = timeToMinutes(start), e = timeToMinutes(end);
  return slots
    .filter(slot => !slot.booked && timeToMinutes(slot.start) < e && s < timeToMinutes(slot.end))
    .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
}
export function addDays(d, n) { const nd = new Date(d); nd.setDate(nd.getDate()+n); return nd; }
export function startOfWeek(d) { const nd = new Date(d); const day = nd.getDay(); return addDays(nd, -day); }
export function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
export function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";
  for (let i = 0; i < 8; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c.slice(0, 4) + "-" + c.slice(4);
}
export function formatPrice(n) { return (n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }); }
export function getAppointmentPrice(appt, service) {
  const basePrice = appt?.price ?? service?.price ?? 0;
  return Math.max(0, basePrice - (appt?.discount || 0));
}

// Al editar un turno se respeta el precio con el que se reservó, aunque el servicio haya aumentado.
// Un turno sin lugar guardado cuenta como del lugar que muestra el formulario (defaultLocationId).
export function editedApptPrice(appt, { serviceId, locationId }, currentPrice, defaultLocationId = null) {
  if (appt.paidByCombo) return 0;
  const sameLocation = (appt.locationId || defaultLocationId) === locationId;
  return appt.price != null && appt.serviceId === serviceId && sameLocation ? appt.price : currentPrice;
}

// ---------- Lugares de atención ----------
// Con 0 lugares se usa la dirección del negocio. Los cupos sin locationId (cargados antes
// de tener lugares) cuentan como del primer lugar.
export function sortLocations(locations) {
  return locations.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
export function slotLocationId(slot, locations) {
  return slot.locationId || locations[0]?.id || null;
}
export function serviceAtLocation(service, locationId) {
  return !locationId || !service.locationIds?.length || service.locationIds.includes(locationId);
}
// Agrupa los servicios por su título (category). Sin ningún título: un único grupo con title "".
// Con títulos: grupos en el orden en que aparecen y los sin título al final, como "Otros".
export function groupServicesByCategory(services) {
  const groups = new Map();
  const loose = [];
  for (const s of services) {
    const title = (s.category || "").trim();
    if (!title) { loose.push(s); continue; }
    const key = title.toLowerCase();
    if (!groups.has(key)) groups.set(key, { title, services: [] });
    groups.get(key).services.push(s);
  }
  if (!groups.size) return loose.length ? [{ title: "", services: loose }] : [];
  const result = [...groups.values()];
  if (loose.length) result.push({ title: "Otros", services: loose });
  return result;
}
export function servicePrice(service, locationId) {
  const p = locationId ? service?.priceByLocation?.[locationId] : undefined;
  return p > 0 ? p : (service?.price || 0);
}
export function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
// El link cobra un monto fijo: si el precio final es otro (descuento, precio por lugar), no se ofrece.
export function servicePaymentLink(service, amount, sessions = 1) {
  const suffix = sessions === 1 ? "" : sessions;
  const link = service?.[`paymentLink${suffix}`]?.trim();
  const price = service?.[`price${suffix}`];
  return link && isHttpsUrl(link) && price > 0 && amount === price ? link : "";
}
// ---------- Suscripción ----------
const DAY_MS = 86400000;
export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7;
export const FOUNDER_MONTHS = 12;
export const FOUNDER_LIMIT = 10;
export const DEFAULT_PRICES = { priceRegular: 14900, priceFounder: 9900 };

function toMillis(value) {
  if (value == null) return null;
  return typeof value === "number" ? value : value.toMillis?.() ?? null;
}
// firestore.rules (acceptsNew) aplica el mismo bloqueo: cambiar los plazos en los dos lugares.
export function subscriptionStatus(business, now = Date.now()) {
  const created = toMillis(business?.createdAt);
  const paid = toMillis(business?.activeUntil);
  if (business?.exempt === true || (created == null && paid == null)) {
    return { state: "exempt", until: null, blocksAt: null };
  }
  const trialEnd = created == null ? 0 : created + TRIAL_DAYS * DAY_MS;
  const until = Math.max(paid ?? 0, trialEnd);
  const blocksAt = until + GRACE_DAYS * DAY_MS;
  let state = "blocked";
  if (paid != null && now < paid) state = "active";
  else if (now < trialEnd) state = "trial";
  else if (now < blocksAt) state = "grace";
  return { state, until, blocksAt };
}
export function addOneMonth(ms) {
  const d = new Date(ms);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d.getTime();
}
export function subscriptionPlan(billing, config, now = Date.now()) {
  const founder = billing?.plan === "founder" && (billing.founderUntil || 0) > now;
  return founder
    ? { plan: "founder", price: config?.priceFounder ?? DEFAULT_PRICES.priceFounder, link: config?.linkFounder || "" }
    : { plan: "regular", price: config?.priceRegular ?? DEFAULT_PRICES.priceRegular, link: config?.linkRegular || "" };
}
// firestore.rules valida lo mismo al crear el negocio.
const RESERVED_SLUGS = ["admin", "agenda", "reservas", "www", "api", "test", "soporte"];
export function isValidSlug(slug) {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug || "")
    && slug.length >= 3 && slug.length <= 40
    && !RESERVED_SLUGS.includes(slug);
}
export function slugFromName(name) {
  return (name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}
// Datos de lugar que se guardan en el turno, para que queden aunque después se edite o borre el lugar.
export function locationSnapshot(location) {
  if (!location) return {};
  return {
    locationId: location.id,
    locationName: location.name || "",
    locationAddress: location.address || "",
    locationAddressDetail: location.addressDetail || "",
  };
}
export function appointmentAddress(appt, businessInfo) {
  return appt?.locationAddress || businessInfo?.address || "";
}
// Datos del turno que se copian a phoneIndex/bookings: el público no puede leer turnos y los
// necesita para cancelar/reprogramar. Lo usan firestoreApi y el script de migración.
export const PUBLIC_APPT_FIELDS = ["giftCardCode", "comboId", "paidByGiftCard", "paidByCombo", "price", "discount", "referredByName", "referralDiscount", "source", "depositPaid", "depositAmount"];
export function publicApptFields(appt) {
  return Object.fromEntries(PUBLIC_APPT_FIELDS.filter(k => appt[k] != null).map(k => [k, appt[k]]));
}
export const REFERRAL_AMOUNT = 5000;
// Descuento por referidos de cada negocio (si no lo configuró, el de siempre). 0 = sin referidos.
export function getReferralAmount(businessInfo) {
  const v = businessInfo?.referralAmount;
  return typeof v === "number" && v >= 0 ? v : REFERRAL_AMOUNT;
}
export function applyClientDiscount(price, discounts, serviceId) {
  const base = price || 0;
  const discount = discounts?.[serviceId];
  if (!discount || !discount.discountType || !discount.discountValue) {
    return { finalPrice: base, discountAmount: 0 };
  }
  const discountAmount = discount.discountType === "percent"
    ? Math.round(base * (discount.discountValue / 100))
    : Math.min(base, discount.discountValue);
  return { finalPrice: Math.max(0, base - discountAmount), discountAmount };
}
export function formatDateLong(dKey) {
  return new Date(dKey + "T00:00:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
}
export function formatDateShort(dKey) {
  const d = new Date(dKey + "T00:00:00");
  const dayName = DAY_NAMES[d.getDay()];
  return `${dayName} ${d.getDate()}/${d.getMonth() + 1}`;
}
export function formatPhoneForWhatsapp(phone) {
  if (!phone) return null;
  let d = phone.replace(/[^\d]/g, "");
  if (!d) return null;
  if (d.startsWith("549") && d.length === 13) return d;
  if (d.startsWith("54") && d.length === 12) return "549" + d.slice(2);
  if (d.startsWith("0")) d = d.slice(1);
  if (d.length === 12) {
    if (d.slice(2, 4) === "15")      d = d.slice(0, 2) + d.slice(4);
    else if (d.slice(3, 5) === "15") d = d.slice(0, 3) + d.slice(5);
    else if (d.slice(4, 6) === "15") d = d.slice(0, 4) + d.slice(6);
  }
  if (d.length < 10) return null;
  return "549" + d;
}

export function isPastSlot(dKey, time, marginMinutes = 0) {
  const now = new Date();
  if (dKey > dateKey(now)) return false;
  if (dKey < dateKey(now)) return true;
  return timeToMinutes(time) <= now.getHours()*60 + now.getMinutes() + marginMinutes;
}

export function GoogleFontsHref() {
  return "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap";
}

export function getRecurringDateKeys(weekdays, weeksCount) {
  const result = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < weeksCount * 7; i++) {
    const d = addDays(today, i);
    if (weekdays.includes(d.getDay())) result.push(dateKey(d));
    if (result.length >= weekdays.length * weeksCount) break;
  }
  return result;
}

export function parseDateKeyAsLocal(str) {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function getRecurringDateKeysByRange(weekdays, fromDate, toDate) {
  const result = [];
  const from = parseDateKeyAsLocal(fromDate);
  const to = parseDateKeyAsLocal(toDate);
  let d = from;
  while (d <= to) {
    if (weekdays.includes(d.getDay())) result.push(dateKey(d));
    d = addDays(d, 1);
  }
  return result;
}

const SOURCE_KEY = "mam_source";

export function captureTrafficSource() {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get("utm_source");
    const fbclid = params.get("fbclid");
    if (!utmSource && !fbclid) return;
    const source = fbclid ? "meta_ads" : utmSource;
    sessionStorage.setItem(SOURCE_KEY, source);
  } catch {}
}

export function getTrafficSource() {
  try { return sessionStorage.getItem(SOURCE_KEY) || ""; } catch { return ""; }
}

export const HOW_FOUND_OPTIONS = [
  { id: "instagram_facebook", label: "Instagram / Facebook" },
  { id: "google", label: "Google" },
  { id: "recomendacion", label: "Recomendación de alguien" },
  { id: "ya_cliente", label: "Ya soy cliente" },
  { id: "otro", label: "Otro" },
];

export function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
export function addMonths(d, n) { return new Date(d.getFullYear(), d.getMonth() + n, 1); }

export function clientHistory(client, appointments) {
  return appointments
    .filter(a =>
      (a.clientId && a.clientId === client.id) ||
      (!a.clientId && a.clientName.trim().toLowerCase() === client.name.trim().toLowerCase())
    )
    .sort((a, b) => (b.dateKey + b.start).localeCompare(a.dateKey + a.start));
}

export function clientStats(client, appointments, services) {
  const hist = clientHistory(client, appointments);
  const completed = hist.filter(a => a.status === "completado");
  const totalSpent = completed.reduce((sum, a) => {
    const svc = services.find(s => s.id === a.serviceId);
    return sum + getAppointmentPrice(a, svc);
  }, 0);
  const ausencias = hist.filter(a => a.status === "ausente").length;
  return { sessions: hist.length, completed: completed.length, totalSpent, ausencias, isNew: hist.length <= 1 };
}

export function getMonthGrid(d) {
  const first = startOfMonth(d);
  const gridStart = addDays(first, -first.getDay());
  const weeks = [];
  let cursor = gridStart;
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
    if (week[6].getMonth() !== d.getMonth() && week[6] > first) break;
  }
  return weeks;
}

// ---------- Diseños de gift card ----------
export const GIFT_CARD_DESIGNS = [
  { id: "classic", name: "Clásico" },
  { id: "hearts", name: "Corazones" },
  { id: "gifts", name: "Regalos" },
  { id: "holidays", name: "Fiestas 2027" },
  { id: "flowers", name: "Flores" },
  { id: "birthday", name: "Cumpleaños" },
  { id: "relax", name: "Relax" },
];
const DEFAULT_GIFT_CARD_DESIGNS = GIFT_CARD_DESIGNS.map(d => d.id).filter(id => id !== "holidays");

export function giftCardDesignId(id) {
  return GIFT_CARD_DESIGNS.some(d => d.id === id) ? id : "classic";
}

// El clásico siempre está, así nunca queda la lista vacía.
export function enabledGiftCardDesigns(businessInfo) {
  const on = businessInfo?.giftCardDesigns || DEFAULT_GIFT_CARD_DESIGNS;
  return GIFT_CARD_DESIGNS.filter(d => d.id === "classic" || on.includes(d.id));
}

// ── Turnos pendientes: gift card, seña, hora de reserva ──

// El código de gift card viaja en el turno desde la reserva; paidByGiftCard recién al confirmar.
export function isGiftCardAppt(appt) {
  return !!(appt?.paidByGiftCard || appt?.giftCardCode);
}

export function formatBookedAt(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getDate()}/${d.getMonth() + 1} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function datesUpTo(dateKeys, maxDateKey) {
  return maxDateKey ? dateKeys.filter(k => k <= maxDateKey) : dateKeys;
}

// Gift cards y combos ya están pagos: no llevan seña.
export function depositApplies(appt) {
  return !isGiftCardAppt(appt) && !appt?.comboId && !appt?.paidByCombo;
}

export function needsDeposit(appt) {
  return depositApplies(appt) && appt?.status === "pendiente" && !appt?.depositPaid;
}

// Un turno pendiente sin seña sigue pendiente al reprogramarse; el resto queda confirmado.
export function rescheduledStatus(oldAppt) {
  return needsDeposit(oldAppt) ? "pendiente" : "confirmado";
}

export function defaultDepositAmount(appt) {
  return Math.round(Math.max(0, (appt?.price || 0) - (appt?.discount || 0)) / 2);
}

export function fillMessage(template, vars) {
  return Object.entries(vars).reduce((msg, [k, v]) => msg.split(`{${k}}`).join(v ?? ""), template || "");
}

export function giftCardPaymentMessage(gc, businessInfo, service) {
  const holder = businessInfo?.transferHolder?.trim();
  const alias = businessInfo?.transferAlias?.trim();
  const link = servicePaymentLink(service, gc.servicePrice);
  const paymentData = [
    ...(alias ? ["Podés transferir a:", holder, `Alias / CVU: ${alias}`] : []),
    link && `${alias ? "O pagar" : "Podés pagar"} acá: ${link}`,
  ].filter(Boolean).join("\n");
  const template = businessInfo?.msgPagoGiftCard || DEFAULT_BUSINESS_INFO.msgPagoGiftCard;
  return fillMessage(paymentData ? template : template.replace(/\{datos_pago\}\n?/g, ""), {
    nombre: gc.buyerName, servicio: gc.serviceName, para: gc.toName, monto: formatPrice(gc.servicePrice), datos_pago: paymentData,
  });
}

// ── Cancelaciones y reprogramaciones del cliente ──

function dayMonth(dKey) {
  if (!dKey) return "?";
  const [, m, d] = dKey.split("-");
  return `${Number(d)}/${Number(m)}`;
}

export function historyEventNotice(e) {
  const from = `${dayMonth(e.originalDateKey)} ${e.originalStart || ""}`.trim();
  if (e.eventType === "reprogramado_cliente") {
    return `Reprogramó: ${e.clientName} · ${from} → ${dayMonth(e.newDateKey)} ${e.newStart || ""}`.trim();
  }
  return `Canceló: ${e.clientName} · ${from}`;
}

export function cancellationsAndNoShows(history, appointments) {
  const groups = new Map();
  const groupFor = (x) => {
    const key = x.clientId || x.clientPhone || x.clientName;
    if (!key) return null;
    if (!groups.has(key)) groups.set(key, { key, clientId: x.clientId || null, clientPhone: x.clientPhone || "", clientName: x.clientName || "", cancellations: [], noShows: [], total: 0 });
    return groups.get(key);
  };
  for (const e of history) {
    if (e.eventType !== "cancelado_cliente") continue;
    groupFor(e)?.cancellations.push({ dateKey: e.originalDateKey, start: e.originalStart });
  }
  for (const a of appointments) {
    if (a.status !== "ausente") continue;
    groupFor(a)?.noShows.push({ dateKey: a.dateKey, start: a.start });
  }
  return [...groups.values()]
    .map(g => ({ ...g, total: g.cancellations.length + g.noShows.length }))
    .sort((a, b) => b.total - a.total || a.clientName.localeCompare(b.clientName));
}
