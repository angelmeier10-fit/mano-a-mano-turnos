import React, { useState, useMemo, useEffect } from "react";
import { Calendar, Plus, X, Check, Clock, ChevronLeft, ChevronRight, Trash2, MessageCircle, DollarSign, CalendarPlus, Copy, Share2, ChevronDown, ChevronUp, Contact, User, Zap } from "lucide-react";
import {
  dateKey, timeToMinutes, minutesToTime, addDays, startOfWeek,
  formatPrice, getAppointmentPrice, editedApptPrice, formatDateLong, formatDateShort, pad, DAY_NAMES, MONTH_NAMES, STATUS, getRecurringDateKeys, getRecurringDateKeysByRange,
  formatPhoneForWhatsapp, parseDateKeyAsLocal, getReferralAmount,
  slotLocationId, serviceAtLocation, servicePrice, locationSnapshot, appointmentAddress, apptSlotIds, freeRanges, applyClientDiscount,
  isGiftCardAppt, formatBookedAt, depositApplies, needsDeposit, defaultDepositAmount, fillMessage, DEFAULT_BUSINESS_INFO, holdsSlot,
} from "../../shared/helpers";
import styles from "../../shared/styles";
import { MonthView, MiniCalendar } from "./CalendarViews";
import { ANAMNESIS_FIELDS, ClientQuickViewModal, CONTACT_NOT_MARKED_MSG } from "./ClientesServiciosViews";
import { markBookingRefCancelled, markBookingRefConfirmed, setBookingRefStatus, deleteBookingRef, updateBookingRef, updateAppointmentWithSlotSwap, releaseAppointmentFranjas, addAppointmentHistory, redeemComboSession, restoreComboSession, restoreGiftCard, setAvailabilitySlotLastMinute, setReferralCredit, updateAppointment, removeFreeRange, restoreFreeRange, updateBookingDeposit } from "../../shared/firestoreApi";

export function AgendaView({
  services, appointments, availability, clients, businessInfo, locations = [], combos = [], giftCards = [],
  onCreateAppt, onUpdateAppt, onDeleteAppt,
  onAddSlot, onRemoveSlot, onCloseDay, onAddSlotsBatch,
  upsertClientByName, pendingGiftCards = 0, onGoGiftCards,
  openApptId, onOpenApptHandled, sharedContact, onSharedContactHandled,
}) {
  const [weekStart, setWeekStart] = useState(startOfWeek(new Date()));
  const [calendarView, setCalendarView] = useState("week");
  const [monthDate, setMonthDate] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [showApptForm, setShowApptForm] = useState(false);
  const [editingAppt, setEditingAppt] = useState(null);
  const [prefillSlot, setPrefillSlot] = useState(null);
  const [showAvailForm, setShowAvailForm] = useState(null);
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const todayKey = dateKey(new Date());
  const multiLoc = locations.length > 1;
  const locationName = (id) => locations.find(l => l.id === id)?.name || "";

  const STATUS_BG = {
    pendiente:  { bg: "#FFF8EC", border: "#C9973A" },
    confirmado: { bg: "#EEF2FB", border: "#5B7EC9" },
    completado: { bg: "#F0EDE8", border: "#5A5550" },
    ausente:    { bg: "#FDF5EC", border: "#B08A3E" },
    liberado:   { bg: "#F3F1EE", border: "#8A8275" },
  };

  const apptsForDay = (d) => appointments
    .filter(a => a.dateKey === dateKey(d) && a.status !== "cancelado")
    .sort((a,b) => timeToMinutes(a.start) - timeToMinutes(b.start));

  const todayAppts = useMemo(() => appointments
    .filter(a => a.dateKey === todayKey && holdsSlot(a.status))
    .sort((a,b) => timeToMinutes(a.start) - timeToMinutes(b.start)), [appointments, todayKey]);

  const tomorrowKey = dateKey(addDays(new Date(), 1));
  const tomorrowAppts = useMemo(() => appointments
    .filter(a => a.dateKey === tomorrowKey && (a.status === "confirmado" || a.status === "pendiente"))
    .sort((a,b) => timeToMinutes(a.start) - timeToMinutes(b.start)), [appointments, tomorrowKey]);

  function reminderWhatsappLink(appt, when) {
    if (!appt.clientPhone) return null;
    const waPhone = formatPhoneForWhatsapp(appt.clientPhone);
    if (!waPhone) return null;
    const svc = services.find(s => s.id === appt.serviceId);
    const template = businessInfo?.msgRecordatorio || "Hola {nombre}! Te recuerdo tu turno de {servicio} {cuando} a las {hora} hs en {direccion}. ¡Te espero!";
    const msg = template
      .replace("{nombre}", appt.clientName)
      .replace("{servicio}", svc?.name || "servicio")
      .replace("{cuando}", when)
      .replace("{hora}", appt.start)
      .replace("{direccion}", appointmentAddress(appt, businessInfo));
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  }

  const monthStats = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${pad(now.getMonth()+1)}`;
    const monthAppts = appointments.filter(a => a.dateKey.startsWith(ym) && holdsSlot(a.status));
    let completedTotal = 0, upcomingTotal = 0, completedCount = 0, ausentCount = 0;
    monthAppts.forEach(a => {
      const svc = services.find(s => s.id === a.serviceId);
      const price = getAppointmentPrice(a, svc);
      if (a.status === "completado") { completedTotal += price; completedCount++; }
      else if (a.status === "confirmado") upcomingTotal += price;
      else if (a.status === "ausente") ausentCount++;
    });
    combos.forEach(c => {
      if (!c.activatedAt || c.status === "pending") return;
      const activatedDate = new Date(c.activatedAt);
      const activatedYm = `${activatedDate.getFullYear()}-${pad(activatedDate.getMonth()+1)}`;
      if (activatedYm === ym) completedTotal += c.pricePaid || 0;
    });
    giftCards.forEach(g => {
      if (!g.activatedAt || g.status === "pending") return;
      const activatedDate = new Date(g.activatedAt);
      const activatedYm = `${activatedDate.getFullYear()}-${pad(activatedDate.getMonth()+1)}`;
      if (activatedYm === ym) completedTotal += g.servicePrice || 0;
    });
    return { completedTotal, upcomingTotal, completedCount, ausentCount };
  }, [appointments, services, combos, giftCards]);

  const availabilityByDate = useMemo(() => {
    const map = {};
    availability.forEach(slot => {
      if (!map[slot.dateKey]) map[slot.dateKey] = [];
      map[slot.dateKey].push(slot);
    });
    return map;
  }, [availability]);

  useEffect(() => {
    if (!openApptId) return;
    const appt = appointments.find(a => a.id === openApptId);
    if (appt) {
      openEditAppt(appt);
      onOpenApptHandled?.();
    }
  }, [openApptId]);

  useEffect(() => {
    if (!sharedContact) return;
    setPrefillSlot({ dateKey: dateKey(new Date()), start: "10:00", clientName: sharedContact.name, clientPhone: sharedContact.phone });
    setEditingAppt(null);
    setShowApptForm(true);
    onSharedContactHandled?.();
  }, [sharedContact]);

  function openNewAppt(slotDate, slotTime, fromSlotId) {
    const slot = fromSlotId ? availability.find(s => s.id === fromSlotId) : null;
    setPrefillSlot({
      dateKey: dateKey(slotDate), start: slotTime || "10:00", fromAvailabilityId: fromSlotId || null,
      ...(slot ? { locationId: slotLocationId(slot, locations) } : {}),
    });
    setEditingAppt(null);
    setShowApptForm(true);
  }
  const [copyingWeek, setCopyingWeek] = useState(false);
  // Copia el patrón de cupos de la semana visible (libres y reservados) a la semana siguiente.
  async function copyWeekToNext() {
    const weekKeys = new Set(days.map(dateKey));
    const source = availability.filter(s => weekKeys.has(s.dateKey));
    if (source.length === 0) {
      window.alert("Esta semana no tiene horarios abiertos para copiar.");
      return;
    }
    if (!window.confirm(`¿Copiar los ${source.length} horarios abiertos de esta semana a la semana siguiente? Los que se superpongan con horarios ya abiertos se saltan.`)) return;
    setCopyingWeek(true);
    try {
      const slots = source.map(s => ({
        dateKey: dateKey(addDays(parseDateKeyAsLocal(s.dateKey), 7)),
        start: s.start,
        end: s.end,
        ...(s.locationId ? { locationId: s.locationId } : {}),
        ...(s.serviceIds?.length ? { serviceIds: s.serviceIds } : {}),
      }));
      const created = await onAddSlotsBatch(slots);
      setWeekStart(addDays(weekStart, 7));
      window.alert(`Se abrieron ${created} horarios en la semana siguiente.`);
    } catch (err) {
      console.error(err);
      window.alert("No se pudieron copiar los horarios. Probá de nuevo.");
    } finally {
      setCopyingWeek(false);
    }
  }
  function openEditAppt(appt) {
    setEditingAppt(appt);
    setPrefillSlot(null);
    setShowApptForm(true);
  }
  function deleteAppt(id, clientPhone) {
    const appt = appointments.find(a => a.id === id);
    if (appt?.paidByCombo && appt.comboId) {
      restoreComboSession(appt.comboId, id).catch((e) => console.error("[deleteAppt] restoreComboSession falló:", e));
    }
    if (appt?.paidByGiftCard && appt.giftCardCode && appt.status !== "cancelado") {
      restoreGiftCard(appt.giftCardCode).catch((e) => console.error("[deleteAppt] restoreGiftCard falló:", e));
    }
    if (appt && holdsSlot(appt.status)) releaseAppointmentFranjas(id, apptSlotIds(appt));
    onDeleteAppt(id);
    deleteBookingRef(clientPhone, id).catch((e) => console.error("[deleteAppt] deleteBookingRef falló:", e));
  }
  async function setApptStatus(id, status, fromAvailabilityId, clientPhone, appt) {
    const reactivating = appt && !holdsSlot(appt.status) && holdsSlot(status);
    if (reactivating) {
      // Vuelve a ocupar el horario; falla si mientras tanto lo reservó otra persona.
      try {
        await updateAppointmentWithSlotSwap(id, [], {
          dateKey: appt.dateKey, start: appt.start, end: appt.end, serviceId: appt.serviceId || null, status,
        });
      } catch (e) {
        alert(`No se pudo reactivar el turno: ${e.message}`);
        return;
      }
    }
    const updates = { status };
    const client = appt?.clientId ? clients.find(c => c.id === appt.clientId) : null;
    const wasCompleted = appt?.status === "completado";
    if (status === "completado" && !wasCompleted && client && !appt.referralCreditApplied
        && !appt.paidByCombo && !appt.paidByGiftCard) {
      const svc = services.find(s => s.id === appt.serviceId);
      // Con referidos apagados (monto 0) se usa el crédito que haya quedado, sin tope por turno.
      const cap = getReferralAmount(businessInfo) || Infinity;
      const applied = Math.min(cap, client.referralCredit || 0, getAppointmentPrice(appt, svc));
      if (applied > 0) {
        updates.discount = (appt.discount || 0) + applied;
        updates.referralCreditApplied = applied;
        await setReferralCredit(client.id, (client.referralCredit || 0) - applied);
      }
    } else if (wasCompleted && status !== "completado" && appt.referralCreditApplied && client) {
      updates.discount = (appt.discount || 0) - appt.referralCreditApplied;
      updates.referralCreditApplied = 0;
      await setReferralCredit(client.id, (client.referralCredit || 0) + appt.referralCreditApplied);
    }
    await onUpdateAppt(id, updates);
    if (status === "cancelado") {
      await releaseAppointmentFranjas(id, apptSlotIds({ fromAvailabilityId, extraAvailabilityIds: appt?.extraAvailabilityIds }));
      if (appt?.paidByCombo && appt.comboId) {
        restoreComboSession(appt.comboId, id).catch((e) => console.error("[setApptStatus] restoreComboSession falló:", e));
      }
      if (appt?.paidByGiftCard && appt.giftCardCode && appt.status !== "cancelado") {
        restoreGiftCard(appt.giftCardCode).catch((e) => console.error("[setApptStatus] restoreGiftCard falló:", e));
      }
      markBookingRefCancelled(clientPhone, id).catch(() => {});
      if (appt) {
        const svc = services.find(s => s.id === appt.serviceId);
        addAppointmentHistory({
          clientId: appt.clientId || null,
          clientPhone: appt.clientPhone || "",
          clientName: appt.clientName || "",
          apptId: id,
          eventType: "cancelado_profesional",
          happenedAt: Date.now(),
          originalDateKey: appt.dateKey,
          originalStart: appt.start,
          originalEnd: appt.end,
          serviceId: appt.serviceId || null,
          serviceName: svc?.name || "",
        });
      }
    } else if (status === "liberado") {
      await releaseAppointmentFranjas(id, apptSlotIds({ fromAvailabilityId, extraAvailabilityIds: appt?.extraAvailabilityIds }));
      setBookingRefStatus(clientPhone, id, "liberado");
    } else if (status === "confirmado") {
      console.log("[setApptStatus] confirmando turno en phoneIndex:", { id, clientPhone });
      markBookingRefConfirmed(clientPhone, id).catch((e) => console.error("[setApptStatus] markBookingRefConfirmed falló:", e));
    } else if (reactivating) {
      setBookingRefStatus(clientPhone, id, status);
    }
  }
  function duplicateAppt(appt) {
    const [y, m, d] = appt.dateKey.split("-").map(Number);
    const nextDate = addDays(new Date(y, m - 1, d), 7);
    setPrefillSlot({
      dateKey: dateKey(nextDate),
      start: appt.start,
      serviceId: appt.serviceId,
      clientName: appt.clientName,
      clientPhone: appt.clientPhone || "",
      notes: appt.notes || "",
      ...(appt.locationId ? { locationId: appt.locationId } : {}),
    });
    setEditingAppt(null);
  }

  // Con nextStatus, además de guardar los cambios del turno editado, lo pasa a ese estado.
  async function saveAppt(data, nextStatus) {
    const willHoldSlot = !editingAppt || holdsSlot(nextStatus || editingAppt.status);
    const duplicate = willHoldSlot && appointments.find(a =>
      holdsSlot(a.status) &&
      a.dateKey === data.dateKey &&
      a.start === data.start &&
      a.id !== (editingAppt?.id)
    );
    if (duplicate) {
      alert(`Ya existe un turno a las ${data.start} el ${data.dateKey}. No se pueden tener turnos duplicados.`);
      return;
    }

    let clientId = null;
    if (data.clientName) {
      try {
        clientId = await upsertClientByName(data.clientName, data.clientPhone);
      } catch (err) {
        console.error("No se pudo registrar la ficha de cliente:", err);
      }
    }
    if (editingAppt) {
      const mergedData = { ...data, ...(clientId ? { clientId } : {}) };
      const heldSlot = holdsSlot(editingAppt.status);
      let slotFields;
      try {
        if (willHoldSlot) {
          slotFields = await updateAppointmentWithSlotSwap(
            editingAppt.id,
            heldSlot ? apptSlotIds(editingAppt) : [],
            heldSlot ? mergedData : { ...mergedData, status: nextStatus },
          );
        } else {
          await onUpdateAppt(editingAppt.id, mergedData);
        }
      } catch (e) {
        alert(e.message || "No se pudo guardar el turno.");
        return;
      }
      if (data.clientPhone) {
        const svc = services.find(s => s.id === data.serviceId);
        updateBookingRef(data.clientPhone, editingAppt.id, {
          dateKey: data.dateKey,
          start: data.start,
          end: data.end,
          ...slotFields,
          serviceName: svc?.name || "",
          ...(data.locationId ? { locationId: data.locationId, locationName: data.locationName, locationAddress: data.locationAddress } : {}),
        }).catch((e) => console.error("[saveAppt] updateBookingRef falló:", e));
      }
      if (editingAppt.dateKey !== data.dateKey || editingAppt.start !== data.start) {
        const oldSvc = services.find(s => s.id === editingAppt.serviceId);
        addAppointmentHistory({
          clientId: clientId || editingAppt.clientId || null,
          clientPhone: data.clientPhone || editingAppt.clientPhone || "",
          clientName: data.clientName || editingAppt.clientName || "",
          apptId: editingAppt.id,
          eventType: "reprogramado_profesional",
          happenedAt: Date.now(),
          originalDateKey: editingAppt.dateKey,
          originalStart: editingAppt.start,
          originalEnd: editingAppt.end,
          serviceId: editingAppt.serviceId || null,
          serviceName: oldSvc?.name || "",
          newApptId: editingAppt.id,
          newDateKey: data.dateKey,
          newStart: data.start,
          newEnd: data.end,
        });
      }
      if (nextStatus) {
        const savedAppt = { ...editingAppt, ...mergedData, ...slotFields };
        setApptStatus(savedAppt.id, nextStatus, savedAppt.fromAvailabilityId, savedAppt.clientPhone, savedAppt);
      }
    } else {
      const weeks = data.repeatWeeks || 1;
      const baseDate = parseDateKeyAsLocal(data.dateKey);
      // La seña es una sola: queda en el primer turno de la serie.
      const { depositPaid, depositAmount, ...withoutDeposit } = data;
      for (let i = 0; i < weeks; i++) {
        const dKey = i === 0 ? data.dateKey : dateKey(addDays(baseDate, 7 * i));
        const dup = appointments.find(a => holdsSlot(a.status) && a.dateKey === dKey && a.start === data.start);
        if (dup) { alert(`Ya existe un turno a las ${data.start} el ${dKey}. Se omitió esa semana.`); continue; }
        try {
          const ref = await onCreateAppt({ status: "confirmado", ...(i === 0 ? data : withoutDeposit), dateKey: dKey, ...(clientId ? { clientId } : {}) });
          if (data.comboId && ref?.id) {
            redeemComboSession(data.comboId, ref.id).catch((e) => console.error("[saveAppt] redeemComboSession falló:", e));
          }
        } catch (e) {
          alert(e.message || "No se pudo guardar el turno.");
          return;
        }
      }
    }
    setShowApptForm(false);
  }

  const weekLabel = `${MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getFullYear()}`;

  return (
    <div style={styles.viewWrap}>
      {pendingGiftCards > 0 && (
        <div style={{ ...styles.giftCardPendingBanner, cursor: "pointer" }} onClick={onGoGiftCards} role="button" tabIndex={0}>
          <span style={{ fontSize: 20 }}>🎁</span>
          <div style={{ flex: 1 }}>
            <span style={{ fontWeight: 700, fontSize: 13.5, color: "#7A5C20" }}>
              {pendingGiftCards} gift card{pendingGiftCards !== 1 ? "s" : ""} pendiente{pendingGiftCards !== 1 ? "s" : ""} de pago
            </span>
            <div style={{ fontSize: 12, color: "#8A7040" }}>Tocá para confirmar el pago y activarlas</div>
          </div>
          <span style={{ color: "#C9973A", fontSize: 18 }}>›</span>
        </div>
      )}
      {todayAppts.length > 0 && (
        <div style={styles.todayCard}>
          <div style={styles.todayCardHeader}>
            <span style={styles.todayCardTitle}>Hoy</span>
            <span style={styles.todayCardCount}>{todayAppts.length} turno{todayAppts.length !== 1 ? "s" : ""}</span>
          </div>
          <div style={styles.todayList}>
            {todayAppts.map(a => {
              const waLink = reminderWhatsappLink(a, "hoy");
              return (
                <div key={a.id} style={styles.todayRow}>
                  <button style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, background: "none", border: "none", cursor: "pointer", padding: 0, textAlign: "left" }} onClick={() => openEditAppt(a)}>
                    <span style={styles.todayTime}>{a.start}</span>
                    <span style={styles.todayName}>{a.clientName}</span>
                    <span style={{ ...styles.statusDot, background: STATUS[a.status]?.color }} />
                  </button>
                  {waLink && a.status !== "completado" && a.status !== "cancelado" && (
                    <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.reminderWaBtn} onClick={e => e.stopPropagation()}>
                      <MessageCircle size={13} /> Recordar
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tomorrowAppts.length > 0 && (
        <div style={styles.reminderCard}>
          <div style={styles.todayCardHeader}>
            <span style={{ ...styles.todayCardTitle, color: "#2A2622" }}>Mañana · recordatorios</span>
            <span style={{ ...styles.todayCardCount, color: "#8A8275" }}>{tomorrowAppts.length} turno{tomorrowAppts.length !== 1 ? "s" : ""}</span>
          </div>
          <div style={styles.todayList}>
            {tomorrowAppts.map(a => {
              const waLink = reminderWhatsappLink(a, "mañana");
              return (
                <div key={a.id} style={styles.reminderRow}>
                  <span style={styles.reminderTime}>{a.start}</span>
                  <span style={styles.reminderName}>{a.clientName}</span>
                  {waLink ? (
                    <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.reminderWaBtn} onClick={e => e.stopPropagation()}>
                      <MessageCircle size={13} /> Recordar
                    </a>
                  ) : (
                    <span style={styles.reminderNoPhone}>Sin tel.</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={styles.statsCard}>
        <div style={styles.statsRow}>
          <DollarSign size={15} color="#6E7F5C" />
          <div>
            <div style={styles.statsValue}>{formatPrice(monthStats.completedTotal)}</div>
            <div style={styles.statsLabel}>Cobrado este mes · {monthStats.completedCount} sesiones</div>
          </div>
        </div>
        {monthStats.upcomingTotal > 0 && (
          <div style={styles.statsSubRow}>Por cobrar (turnos confirmados): {formatPrice(monthStats.upcomingTotal)}</div>
        )}
        {monthStats.ausentCount > 0 && (
          <div style={styles.statsSubRowWarn}>{monthStats.ausentCount} inasistencia{monthStats.ausentCount !== 1 ? "s" : ""} este mes</div>
        )}
      </div>

      <button style={styles.recurringBtn} onClick={() => setShowRecurringForm(true)}>
        <CalendarPlus size={15} /> Cargar horario semanal recurrente
      </button>
      <button style={styles.recurringBtn} onClick={() => setShowExportModal(true)}>
        <Share2 size={15} /> Exportar disponibilidad
      </button>

      <div style={styles.viewToggle}>
        <button
          style={{ ...styles.viewToggleBtn, ...(calendarView === "week" ? styles.viewToggleBtnActive : {}) }}
          onClick={() => setCalendarView("week")}
        >
          Semana
        </button>
        <button
          style={{ ...styles.viewToggleBtn, ...(calendarView === "month" ? styles.viewToggleBtnActive : {}) }}
          onClick={() => setCalendarView("month")}
        >
          Mes
        </button>
      </div>

      {calendarView === "month" ? (
        <>
          <div style={styles.weekNav}>
            <button style={styles.navBtn} onClick={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1))}>
              <ChevronLeft size={18} />
            </button>
            <div style={{ textAlign: "center" }}>
              <div style={styles.weekLabel}>{MONTH_NAMES[monthDate.getMonth()]} {monthDate.getFullYear()}</div>
              <button style={styles.todayBtn} onClick={() => setMonthDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Hoy</button>
            </div>
            <button style={styles.navBtn} onClick={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1))}>
              <ChevronRight size={18} />
            </button>
          </div>
          <MonthView
            appointments={appointments}
            monthDate={monthDate}
            onSelectDay={(d) => {
              setWeekStart(startOfWeek(d));
              setCalendarView("week");
            }}
          />
        </>
      ) : (
        <>
          <div style={styles.weekNav}>
            <button style={styles.navBtn} onClick={() => setWeekStart(addDays(weekStart, -7))}>
              <ChevronLeft size={18} />
            </button>
            <div style={{ textAlign: "center" }}>
              <div style={styles.weekLabel}>{weekLabel}</div>
              <button style={styles.todayBtn} onClick={() => setWeekStart(startOfWeek(new Date()))}>Hoy</button>
            </div>
            <button style={styles.navBtn} onClick={() => setWeekStart(addDays(weekStart, 7))}>
              <ChevronRight size={18} />
            </button>
          </div>
          <button style={{ ...styles.recurringBtn, marginBottom: 14 }} onClick={copyWeekToNext} disabled={copyingWeek}>
            <Copy size={15} /> {copyingWeek ? "Copiando…" : "Copiar horarios de esta semana a la siguiente"}
          </button>

          <div style={styles.weekGrid}>
            {days.map((d, i) => {
              const isToday = dateKey(d) === todayKey;
              const dKey = dateKey(d);
              const dayAppts = apptsForDay(d);
              const dayAvail = (availabilityByDate[dKey] || []).slice().sort((a,b) => timeToMinutes(a.start)-timeToMinutes(b.start));
              const openSlots = dayAvail.flatMap(franja => freeRanges(franja).map(r => ({
                ...franja, start: minutesToTime(r.start), end: minutesToTime(r.end),
              })));
              // Sin turnos se borra el horario entero; con turnos, solo ese tramo libre.
              const removeOpenSlot = (slot) => (slot.busy?.length
                ? removeFreeRange(slot.id, slot.start, slot.end)
                : onRemoveSlot(slot.id)
              ).catch(err => alert("No se pudo quitar el horario: " + err.message));

              return (
                <div key={i} style={{ ...styles.dayCol, ...(isToday ? styles.dayColToday : {}) }}>
                  <div style={styles.dayHeader}>
                    <span style={styles.dayName}>{DAY_NAMES[d.getDay()]}</span>
                    <span style={{ ...styles.dayNum, ...(isToday ? styles.dayNumToday : {}) }}>{d.getDate()}</span>
                    <button style={styles.availAddBtn} onClick={() => setShowAvailForm(dKey)} title="Abrir horarios">
                      <CalendarPlus size={14} />
                    </button>
                  </div>
                  <div style={styles.dayBody}>
                    {dayAppts.length === 0 && openSlots.length === 0 && (
                      <button style={styles.emptySlot} onClick={() => openNewAppt(d)}>
                        <Plus size={14} />
                      </button>
                    )}
                    {[
                      ...dayAppts.map(a => ({ type: "appt", start: a.start, data: a })),
                      ...openSlots.map(s => ({ type: "slot", start: s.start, data: s })),
                    ]
                      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
                      .map(item => {
                        if (item.type === "appt") {
                          const a = item.data;
                          const svc = services.find(s => s.id === a.serviceId) || {};
                          const maxDur = Math.max(...services.map(s => s.duration), 60);
                          const thickness = 3 + Math.round((svc.duration / maxDur) * 7);
                          return (
                            <button
                              key={a.id}
                              onClick={() => openEditAppt(a)}
                              style={{
                                ...styles.apptCard,
                                background: STATUS_BG[a.status]?.bg || "#FAF7F1",
                                borderLeftWidth: thickness,
                                borderLeftColor: STATUS_BG[a.status]?.border || "#B5654A",
                              }}
                            >
                              <div style={styles.apptTopRow}>
                                <span style={styles.apptTime}>{a.start}–{a.end}</span>
                                <span style={{ fontSize: 10, fontWeight: 700, color: STATUS_BG[a.status]?.border, letterSpacing: "0.02em" }}>
                                  {STATUS[a.status]?.label}
                                </span>
                              </div>
                              <div style={styles.apptClient}>{a.clientName}</div>
                              {multiLoc && a.locationName && <div style={{ fontSize: 10.5, color: "#8A8275" }}>{a.locationName}</div>}
                              <div style={styles.apptService}>
                                {svc.name}
                                {needsDeposit(a) && <span style={{ marginLeft: 5, fontSize: 10, background: "#F5E8CF", color: "#8A6A20", borderRadius: 6, padding: "1px 6px", fontWeight: 700 }}>Sin seña</span>}
                                {isGiftCardAppt(a) && <span style={{ marginLeft: 5, fontSize: 10, background: "#EBF3E6", color: "#4A5A40", borderRadius: 6, padding: "1px 6px", fontWeight: 700 }}>🎁 Gift Card</span>}
                                {a.paidByCombo && <span style={{ marginLeft: 5, fontSize: 10, background: "#EAE3F5", color: "#4A3E6B", borderRadius: 6, padding: "1px 6px", fontWeight: 700 }}>📦 Combo</span>}
                              </div>
                            </button>
                          );
                        }
                        const slot = item.data;
                        return (
                          <div key={`${slot.id}-${slot.start}`} style={styles.openSlotCard}>
                            <div style={styles.openSlotInfo}>
                              <Clock size={12} color="#6E7F5C" />
                              <span>{slot.start}–{slot.end}</span>
                              <span style={styles.openSlotTag}>{(multiLoc && locationName(slotLocationId(slot, locations))) || "Libre"}</span>
                              {slot.serviceIds?.length > 0 && (
                                <span style={styles.openSlotTag}>Solo {slot.serviceIds.map(id => services.find(sv => sv.id === id)?.name).filter(Boolean).join(", ")}</span>
                              )}
                            </div>
                            <div style={{ display: "flex", gap: 4 }}>
                              <button
                                style={slot.allowLastMinute ? styles.slotMiniBtn : styles.slotMiniBtnGhost}
                                onClick={() => setAvailabilitySlotLastMinute(slot.id, !slot.allowLastMinute).catch(err => alert("No se pudo actualizar el horario: " + err.message))}
                                title={slot.allowLastMinute ? "Visible en reservas hasta la hora de inicio (tocá para volver a ocultarlo 1 h antes)" : "Mostrar en reservas aunque falte menos de 1 h"}
                              >
                                <Zap size={12} />
                              </button>
                              <button style={styles.slotMiniBtn} onClick={() => openNewAppt(d, slot.start, slot.id)} title="Cargar turno acá">
                                <Plus size={12} />
                              </button>
                              <button style={styles.slotMiniBtnGhost} onClick={() => removeOpenSlot(slot)} title="Quitar horario">
                                <X size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    }
                    {(dayAppts.length > 0 || openSlots.length > 0) && (
                      <button style={styles.addMoreBtn} onClick={() => openNewAppt(d)}>
                        <Plus size={12} /> Agregar turno
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {showApptForm && (
        <ApptFormModal
          key={editingAppt ? `edit-${editingAppt.id}` : `new-${prefillSlot?.dateKey}-${prefillSlot?.clientName || ""}`}
          services={services}
          clients={clients}
          appointments={appointments}
          combos={combos}
          businessInfo={businessInfo}
          locations={locations}
          initial={editingAppt}
          prefill={prefillSlot}
          onClose={() => setShowApptForm(false)}
          onSave={saveAppt}
          onDelete={editingAppt ? () => { deleteAppt(editingAppt.id, editingAppt.clientPhone); setShowApptForm(false); } : null}
          onStatusChange={editingAppt ? (status) => { setApptStatus(editingAppt.id, status, editingAppt.fromAvailabilityId, editingAppt.clientPhone, editingAppt); setShowApptForm(false); } : null}
          onDuplicate={editingAppt ? () => duplicateAppt(editingAppt) : null}
        />
      )}

      {showAvailForm && (
        <AvailabilityFormModal
          dateKey={showAvailForm}
          existing={availabilityByDate[showAvailForm] || []}
          services={services}
          locations={locations}
          onClose={() => setShowAvailForm(null)}
          onAdd={(slot) => onAddSlot({ dateKey: showAvailForm, ...slot })}
          onRemove={(slotId) => onRemoveSlot(slotId)}
          onCloseDay={onCloseDay}
        />
      )}

      {showRecurringForm && (
        <RecurringAvailabilityModal
          services={services}
          locations={locations}
          onClose={() => setShowRecurringForm(false)}
          onConfirm={onAddSlotsBatch}
        />
      )}
      {showExportModal && (
        <ExportDisponibilidadModal
          availability={availability}
          appointments={appointments}
          businessInfo={businessInfo}
          locations={locations}
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}

function LocationPicker({ locations, value, onChange, label = "Lugar" }) {
  if (locations.length < 2) return null;
  return (
    <>
      <label style={{ ...styles.fieldLabel, marginTop: 10 }}>{label}</label>
      <div style={{ ...styles.weekdayPicker, flexWrap: "wrap" }}>
        {locations.map(loc => (
          <button
            type="button"
            key={loc.id}
            onClick={() => onChange(loc.id)}
            style={{ ...styles.weekdayChip, width: "auto", padding: "0 12px", ...(value === loc.id ? styles.weekdayChipActive : {}) }}
          >
            {loc.name}
          </button>
        ))}
      </div>
    </>
  );
}

// "Solo para": servicios a los que se les ofrece la franja. Sin ninguno elegido, sirve para todos.
function ServiceOnlyPicker({ services, value, onChange }) {
  if (services.length < 2) return null;
  const toggle = (id) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);
  return (
    <>
      <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Solo para (opcional)</label>
      <div style={{ ...styles.weekdayPicker, flexWrap: "wrap" }}>
        {services.map(s => (
          <button
            type="button"
            key={s.id}
            onClick={() => toggle(s.id)}
            style={{ ...styles.weekdayChip, width: "auto", padding: "0 12px", ...(value.includes(s.id) ? styles.weekdayChipActive : {}) }}
          >
            {s.name}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 11.5, color: "#8A8275", margin: "4px 0 0" }}>
        {value.length ? "Este horario solo se ofrece para los servicios marcados." : "Sin marcar ninguno, el horario sirve para todos los servicios."}
      </p>
    </>
  );
}

// Dos formas de abrir horarios: de corrido ("de 9 a 13") o turnos sueltos (tocando cada hora).
function OpenModePicker({ value, onChange }) {
  const options = [{ value: "range", label: "De corrido" }, { value: "single", label: "Turnos sueltos" }];
  return (
    <div style={{ ...styles.weekdayPicker, margin: "10px 0 0" }}>
      {options.map(o => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          style={{ ...styles.weekdayChip, flex: 1, width: "auto", ...(value === o.value ? styles.weekdayChipActive : {}) }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function TimeRangeInputs({ start, end, onChange }) {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <span style={{ fontSize: 12.5, color: "#8A8275" }}>De</span>
      <input type="time" step={300} style={{ ...styles.input, flex: 1, margin: 0, height: 38 }} value={start} onChange={e => onChange(e.target.value, end)} />
      <span style={{ fontSize: 12.5, color: "#8A8275" }}>a</span>
      <input type="time" step={300} style={{ ...styles.input, flex: 1, margin: 0, height: 38 }} value={end} onChange={e => onChange(start, e.target.value)} />
    </div>
  );
}

// Horarios cada 30 min entre las 8 y las 22, que alcancen a terminar antes de las 22.
function halfHourTimes(slotLength) {
  const times = [];
  for (let t = 8 * 60; t + slotLength <= 22 * 60; t += 30) times.push(minutesToTime(t));
  return times;
}

function DurationPicker({ value, onChange }) {
  return (
    <div style={{ ...styles.weekdayPicker, alignItems: "center" }}>
      {[30, 45, 60, 90, 120].map(len => (
        <button
          type="button"
          key={len}
          onClick={() => onChange(len)}
          style={{ ...styles.weekdayChip, width: 52, ...(value === len ? styles.weekdayChipActive : {}) }}
        >
          {len}
        </button>
      ))}
      <input
        type="number" min={10} step={5}
        style={{ ...styles.input, width: 70, margin: 0, height: 38 }}
        value={value}
        onChange={e => { const n = Number(e.target.value); if (n >= 10) onChange(n); }}
      />
      <span style={{ fontSize: 12.5, color: "#8A8275" }}>min</span>
    </div>
  );
}

function CustomTimeInput({ onAdd }) {
  const [time, setTime] = useState("");
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 8 }}>
      <span style={{ fontSize: 12.5, color: "#8A8275" }}>Otro horario:</span>
      <input type="time" style={{ ...styles.input, flex: 1, margin: 0, height: 38 }} value={time} onChange={e => setTime(e.target.value)} />
      <button
        type="button"
        disabled={!time}
        onClick={() => { onAdd(time); setTime(""); }}
        style={{ ...styles.weekdayChip, width: 42, opacity: time ? 1 : 0.5 }}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

const validRange = (r) => r.start && r.end && timeToMinutes(r.end) > timeToMinutes(r.start);
const serviceNames = (ids, services) => ids.map(id => services.find(s => s.id === id)?.name).filter(Boolean).join(", ");
const franjaTaken = (f) => f.booked || f.busy?.length > 0;

function AvailabilityFormModal({ dateKey: dKey, existing, services = [], locations = [], onClose, onAdd, onRemove, onCloseDay }) {
  const [errorMsg, setErrorMsg] = useState(null);
  const [locationId, setLocationId] = useState(
    (existing[0] && slotLocationId(existing[0], locations)) || locations[0]?.id || null
  );
  const [mode, setMode] = useState("range");
  const [range, setRange] = useState({ start: "09:00", end: "13:00" });
  const [slotLength, setSlotLength] = useState(60);
  const [serviceIds, setServiceIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(new Set());

  const sorted = existing.slice().sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
  const removableIds = sorted.filter(f => !franjaTaken(f)).map(f => f.id);
  const hasReservedSlots = sorted.some(franjaTaken);
  const extraFields = () => ({
    ...(serviceIds.length ? { serviceIds } : {}),
    ...(locations.length > 1 && locationId ? { locationId } : {}),
  });

  async function addFranja() {
    if (!validRange(range)) { setErrorMsg("La hora de fin tiene que ser después de la de inicio."); return; }
    setErrorMsg(null);
    setSaving(true);
    try {
      await onAdd({ start: range.start, end: range.end, ...extraFields() });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeFranja(id) {
    setErrorMsg(null);
    try { await onRemove(id); } catch (err) { setErrorMsg(err.message); }
  }

  async function removeTramo(id, start, end) {
    setErrorMsg(null);
    try { await removeFreeRange(id, start, end); } catch (err) { setErrorMsg(err.message); }
  }

  async function reopenTramo(id, removedRange) {
    setErrorMsg(null);
    try { await restoreFreeRange(id, removedRange); } catch (err) { setErrorMsg(err.message); }
  }

  // Turnos sueltos: cada hora tocada abre un horario de la duración elegida.
  const overlaps = (s, e, other) => s < timeToMinutes(other.end) && timeToMinutes(other.start) < e;
  const chipTimes = [...new Set([...halfHourTimes(slotLength), ...existing.map(f => f.start)])]
    .sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
  function chipFor(time) {
    const slot = existing.find(f => f.start === time);
    if (slot) return { time, slot, state: franjaTaken(slot) ? "booked" : "open" };
    const s = timeToMinutes(time);
    return { time, state: existing.some(f => overlaps(s, s + slotLength, f)) ? "blocked" : "free" };
  }
  const chips = chipTimes.map(chipFor);
  async function toggleChip(chip) {
    if (pending.has(chip.time)) return;
    setErrorMsg(null);
    setPending(prev => new Set(prev).add(chip.time));
    try {
      if (chip.state === "open") await onRemove(chip.slot.id);
      else if (chip.state === "free") await onAdd({ start: chip.time, end: minutesToTime(timeToMinutes(chip.time) + slotLength), ...extraFields() });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setPending(prev => { const next = new Set(prev); next.delete(chip.time); return next; });
    }
  }
  function addCustomTime(time) {
    const chip = chipFor(time);
    if (chip.state === "free") toggleChip(chip);
    else setErrorMsg(`Las ${time} se superponen con otro horario abierto.`);
  }
  const chipStyle = {
    open:    { background: "#6E7F5C", borderColor: "#6E7F5C", color: "#fff" },
    booked:  { background: "#F5EBD6", borderColor: "#B08A3E", color: "#B08A3E", cursor: "default" },
    blocked: { background: "#F0EDE8", borderColor: "#E2DCD0", color: "#B8AFA0", cursor: "default" },
    free:    {},
  };

  function handleCloseDay() {
    if (removableIds.length === 0) return;
    const msg = hasReservedSlots
      ? "Esto va a quitar los horarios sin turnos de este día. Los que tienen turnos no se tocan. ¿Confirmás?"
      : "¿Cerrar este día? Se van a borrar todos los horarios que abriste.";
    if (window.confirm(msg)) {
      onCloseDay(removableIds);
      onClose();
    }
  }

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h3 style={styles.modalTitle}>Horarios · {formatDateLong(dKey)}</h3>
          <button type="button" style={styles.iconBtn} onClick={onClose}><X size={18} /></button>
        </div>
        <p style={styles.helperText}>
          En cada horario abierto entran los turnos que quepan según lo que dura cada servicio y su descanso.
        </p>
        <OpenModePicker value={mode} onChange={(m) => { setMode(m); setErrorMsg(null); }} />
        <LocationPicker locations={locations} value={locationId} onChange={setLocationId} label="Lugar de los horarios nuevos" />
        <ServiceOnlyPicker services={services} value={serviceIds} onChange={setServiceIds} />

        {mode === "range" ? (
          <>
            {sorted.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, margin: "12px 0 4px" }}>
                {sorted.map(f => (
                  <div key={f.id} style={{ ...styles.openSlotCard, alignItems: "flex-start" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 13 }}>
                      <strong>{f.start}–{f.end}</strong>
                      {locations.length > 1 && <span style={{ fontSize: 11.5, color: "#8A8275" }}>{locations.find(l => l.id === slotLocationId(f, locations))?.name}</span>}
                      {f.serviceIds?.length > 0 && <span style={{ fontSize: 11.5, color: "#8A8275" }}>Solo {serviceNames(f.serviceIds, services)}</span>}
                      {f.booked && <span style={{ fontSize: 11.5, color: "#B08A3E", fontWeight: 600 }}>Reservado</span>}
                      {f.busy?.length > 0 && (
                        <span style={{ fontSize: 11.5, color: "#B08A3E", fontWeight: 600 }}>
                          {f.busy.length} turno{f.busy.length !== 1 ? "s" : ""}: {f.busy.slice().sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start)).map(b => b.start).join(", ")}
                        </span>
                      )}
                      {f.busy?.length > 0 && freeRanges(f).map(r => {
                        const start = minutesToTime(r.start), end = minutesToTime(r.end);
                        return (
                          <span key={start} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#6E7F5C" }}>
                            Libre {start}–{end}
                            <button type="button" style={styles.slotMiniBtnGhost} onClick={() => removeTramo(f.id, start, end)} title="Quitar este tramo libre">
                              <X size={12} />
                            </button>
                          </span>
                        );
                      })}
                      {f.removed?.map(r => (
                        <span key={`removed-${r.start}`} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#8A8275" }}>
                          Quitado {r.start}–{r.end}
                          <button type="button" style={styles.slotMiniBtnGhost} onClick={() => reopenTramo(f.id, r)} title="Volver a abrir este tramo">
                            <Plus size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    {!franjaTaken(f) && (
                      <button type="button" style={styles.slotMiniBtnGhost} onClick={() => removeFranja(f.id)} title="Quitar horario">
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <label style={{ ...styles.fieldLabel, marginTop: 12 }}>Abrir horario</label>
            <TimeRangeInputs start={range.start} end={range.end} onChange={(start, end) => setRange({ start, end })} />
            <button type="button" style={{ ...styles.recurringBtn, margin: "12px 0 0" }} onClick={addFranja} disabled={saving}>
              <Plus size={15} /> {saving ? "Agregando…" : "Agregar horario"}
            </button>
          </>
        ) : (
          <>
            <label style={{ ...styles.fieldLabel, marginTop: 12 }}>Duración de cada horario</label>
            <DurationPicker value={slotLength} onChange={setSlotLength} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, margin: "12px 0 0" }}>
              {chips.map(chip => (
                <button
                  type="button"
                  key={chip.time}
                  disabled={chip.state === "booked" || chip.state === "blocked"}
                  onClick={() => toggleChip(chip)}
                  title={chip.state === "booked" ? "Tiene turnos" : chip.state === "blocked" ? "Se superpone con otro horario abierto" : chip.slot ? `${chip.slot.start}–${chip.slot.end}` : undefined}
                  style={{ ...styles.weekdayChip, width: "100%", ...chipStyle[chip.state], opacity: pending.has(chip.time) ? 0.5 : 1 }}
                >
                  {chip.time}
                </button>
              ))}
            </div>
            <CustomTimeInput onAdd={addCustomTime} />
            <p style={{ fontSize: 11.5, color: "#8A8275", margin: "10px 0 0" }}>
              Tocá una hora para abrirla y tocala de nuevo para quitarla.{" "}
              <span style={{ color: "#6E7F5C", fontWeight: 700 }}>Verde</span>: abierto ·{" "}
              <span style={{ color: "#B08A3E", fontWeight: 700 }}>dorado</span>: con turnos
            </p>
          </>
        )}

        {errorMsg && (
          <p style={{ fontSize: 12, color: "#A6483A", margin: "10px 0 0", fontWeight: 600 }}>{errorMsg}</p>
        )}

        {removableIds.length > 0 && (
          <button type="button" style={{ ...styles.closeDayBtn, marginTop: 12 }} onClick={handleCloseDay}>
            <X size={14} /> Cerrar día completo
          </button>
        )}

        <div style={styles.modalActions}>
          <div style={{ flex: 1 }} />
          <button type="button" style={styles.saveBtn} onClick={onClose}>
            <Check size={16} /> Listo
          </button>
        </div>
      </div>
    </div>
  );
}

function RecurringAvailabilityModal({ services = [], locations = [], onClose, onConfirm }) {
  const todayStr = dateKey(new Date());
  const [locationId, setLocationId] = useState(locations[0]?.id || null);
  const [selectedDays, setSelectedDays] = useState([1, 2, 3, 4, 5]);
  const [mode, setMode] = useState("range");
  const [ranges, setRanges] = useState([{ start: "09:00", end: "13:00" }]);
  const [slotLength, setSlotLength] = useState(60);
  const [selectedTimes, setSelectedTimes] = useState(["10:00", "11:00", "12:00", "13:00"]);
  const [serviceIds, setServiceIds] = useState([]);
  const [weeks, setWeeks] = useState(4);
  const [saving, setSaving] = useState(false);
  const [fromDate, setFromDate] = useState(todayStr);
  const toDate = fromDate ? dateKey(addDays(parseDateKeyAsLocal(fromDate), weeks * 7 - 1)) : "";

  const weekdayOptions = [
    { value: 1, label: "Lun" }, { value: 2, label: "Mar" }, { value: 3, label: "Mié" },
    { value: 4, label: "Jue" }, { value: 5, label: "Vie" }, { value: 6, label: "Sáb" }, { value: 0, label: "Dom" },
  ];

  function toggleDay(day) {
    setSelectedDays(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day].sort());
  }
  const setRange = (i, start, end) => setRanges(prev => prev.map((r, j) => j === i ? { start, end } : r));

  // Turnos sueltos: horas elegidas con la duración de cada horario.
  const byTime = (a, b) => timeToMinutes(a) - timeToMinutes(b);
  const timeOptions = [...new Set([...halfHourTimes(slotLength), ...selectedTimes])].sort(byTime);
  const clashes = (a, b, len) => Math.abs(timeToMinutes(a) - timeToMinutes(b)) < len;
  const isBlocked = (time) => !selectedTimes.includes(time) && selectedTimes.some(t => clashes(t, time, slotLength));
  // Al alargar la duración, se descartan las horas elegidas que pasarían a superponerse.
  function changeSlotLength(len) {
    setSlotLength(len);
    setSelectedTimes(prev => prev.slice().sort(byTime).reduce((kept, t) => {
      if (kept.length === 0 || !clashes(kept[kept.length - 1], t, len)) kept.push(t);
      return kept;
    }, []));
  }
  function toggleTime(time) {
    if (selectedTimes.includes(time)) setSelectedTimes(prev => prev.filter(t => t !== time));
    else if (!isBlocked(time)) setSelectedTimes(prev => [...prev, time]);
  }

  const dayRanges = mode === "range"
    ? ranges.slice().sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
    : selectedTimes.slice().sort(byTime).map(t => ({ start: t, end: minutesToTime(timeToMinutes(t) + slotLength) }));
  const overlapping = mode === "range" && dayRanges.some((r, i) => i > 0 && timeToMinutes(r.start) < timeToMinutes(dayRanges[i - 1].end));
  const rangesOk = dayRanges.length > 0 && dayRanges.every(validRange) && !overlapping;
  const dateKeys = selectedDays.length > 0 && fromDate
    ? getRecurringDateKeysByRange(selectedDays, fromDate, toDate)
    : [];
  const totalSlots = rangesOk ? dateKeys.length * dayRanges.length : 0;

  async function handleConfirm() {
    if (totalSlots === 0 || saving) return;
    setSaving(true);
    const allSlots = [];
    dateKeys.forEach(dKey => {
      dayRanges.forEach(r => allSlots.push({
        dateKey: dKey, start: r.start, end: r.end,
        ...(serviceIds.length ? { serviceIds } : {}),
        ...(locations.length > 1 && locationId ? { locationId } : {}),
      }));
    });
    try {
      const created = await onConfirm(allSlots);
      if (created < allSlots.length) {
        window.alert(`Se abrieron ${created} horarios. Se saltaron ${allSlots.length - created} que se superponían con horarios ya abiertos.`);
      }
      onClose();
    } catch (err) {
      console.error(err);
      window.alert("Hubo un problema al cargar el horario. Probá de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h3 style={styles.modalTitle}>Horario semanal recurrente</h3>
          <button type="button" style={styles.iconBtn} onClick={onClose}><X size={18} /></button>
        </div>
        <p style={styles.helperText}>
          Elegí los días y los horarios en que atendés. En cada horario entran los turnos que quepan según lo que dura cada servicio y su descanso.
        </p>
        <LocationPicker locations={locations} value={locationId} onChange={setLocationId} />

        <label style={styles.fieldLabel}>Días</label>
        <div style={styles.weekdayPicker}>
          {weekdayOptions.map(opt => (
            <button
              type="button"
              key={opt.value}
              onClick={() => toggleDay(opt.value)}
              style={{ ...styles.weekdayChip, ...(selectedDays.includes(opt.value) ? styles.weekdayChipActive : {}) }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label style={{ ...styles.fieldLabel, marginTop: 14 }}>Horario</label>
        <OpenModePicker value={mode} onChange={setMode} />
        {mode === "range" ? (
          <>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10 }}>
              {ranges.map((r, i) => (
                <div key={i} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <div style={{ flex: 1 }}>
                    <TimeRangeInputs start={r.start} end={r.end} onChange={(start, end) => setRange(i, start, end)} />
                  </div>
                  {ranges.length > 1 && (
                    <button type="button" style={styles.slotMiniBtnGhost} onClick={() => setRanges(prev => prev.filter((_, j) => j !== i))} title="Quitar">
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" style={{ ...styles.addMoreBtn, marginTop: 6 }} onClick={() => setRanges(prev => [...prev, { start: "15:00", end: "19:00" }])}>
              <Plus size={12} /> Agregar otro horario (ej. a la tarde)
            </button>
            {overlapping && <p style={{ fontSize: 12, color: "#A6483A", margin: "6px 0 0", fontWeight: 600 }}>Los horarios se superponen.</p>}
          </>
        ) : (
          <>
            <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Duración de cada horario</label>
            <DurationPicker value={slotLength} onChange={changeSlotLength} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 10 }}>
              {timeOptions.map(time => (
                <button
                  type="button"
                  key={time}
                  disabled={isBlocked(time)}
                  onClick={() => toggleTime(time)}
                  style={{
                    ...styles.weekdayChip, width: "100%",
                    ...(selectedTimes.includes(time) ? styles.weekdayChipActive : {}),
                    ...(isBlocked(time) ? { color: "#C9BFA8", borderColor: "#E8E2D8", cursor: "default" } : {}),
                  }}
                >
                  {time}
                </button>
              ))}
            </div>
            <CustomTimeInput onAdd={toggleTime} />
          </>
        )}

        <ServiceOnlyPicker services={services} value={serviceIds} onChange={setServiceIds} />

        <label style={{ ...styles.fieldLabel, marginTop: 14 }}>Empieza el</label>
        <input type="date" style={styles.input} value={fromDate} min={todayStr} onChange={e => setFromDate(e.target.value)} />

        <label style={{ ...styles.fieldLabel, marginTop: 14 }}>Repetir por</label>
        <div style={styles.weekdayPicker}>
          {[1, 2, 4, 8].map(w => (
            <button
              type="button"
              key={w}
              onClick={() => setWeeks(w)}
              style={{ ...styles.weekdayChip, width: 84, ...(weeks === w ? styles.weekdayChipActive : {}) }}
            >
              {w} semana{w !== 1 ? "s" : ""}
            </button>
          ))}
        </div>

        <p style={styles.recurringPreview}>
          {totalSlots === 0
            ? "Elegí al menos un día, un horario válido y la fecha de inicio para ver la vista previa."
            : mode === "range"
              ? `Se van a abrir ${dateKeys.length} días (del ${formatDateShort(fromDate)} al ${formatDateShort(toDate)}), ${dayRanges.map(r => `${r.start} a ${r.end}`).join(" y ")}.`
              : `Se van a abrir ${totalSlots} horarios de ${slotLength} min (${dayRanges.length} por día, ${dateKeys.length} días, del ${formatDateShort(fromDate)} al ${formatDateShort(toDate)}).`}
        </p>

        <div style={styles.modalActions}>
          <div style={{ flex: 1 }} />
          <button type="button" style={styles.cancelBtn} onClick={onClose}>Cancelar</button>
          <button type="button" style={styles.saveBtn} onClick={handleConfirm} disabled={totalSlots === 0 || saving}>
            <Check size={16} /> {saving ? "Cargando…" : "Cargar horario"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TurnoAnamnesisSection({ client }) {
  const [open, setOpen] = useState(false);
  const hasData = client.anamnesis && Object.values(client.anamnesis).some(v => v?.trim());

  return (
    <div style={{ marginBottom: 12 }}>
      <button
        type="button"
        style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none",
          cursor: "pointer", padding: "8px 0", color: "#2A2622", fontSize: 13, fontWeight: 600, width: "100%" }}
        onClick={() => setOpen(v => !v)}
      >
        <span style={{ flex: 1, textAlign: "left" }}>Anamnesis</span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      {open && (
        <div style={{ background: "#E8E2D8", borderRadius: 10, padding: 14 }}>
          {!hasData ? (
            <p style={styles.emptyMsg}>Sin anamnesis cargada.</p>
          ) : (
            ANAMNESIS_FIELDS.filter(f => client.anamnesis?.[f.key]?.trim()).map(f => (
              <div key={f.key} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 11, color: "#8A7E70", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{f.label}</div>
                <div style={{ fontSize: 13, color: "#2A2622", marginTop: 2 }}>{client.anamnesis[f.key]}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// Turno que llegó por el link de referidos: una vez completado, se elige a qué cliente
// corresponde el nombre que escribió y se le acredita el descuento para su próximo turno.
function DepositSection({ appt, businessInfo, serviceName }) {
  const [paid, setPaid] = useState(!!appt.depositPaid);
  const [amount, setAmount] = useState(String(appt.depositAmount ?? defaultDepositAmount(appt)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const waPhone = formatPhoneForWhatsapp(appt.clientPhone);
  const msg = fillMessage(businessInfo?.msgSena || DEFAULT_BUSINESS_INFO.msgSena, {
    nombre: appt.clientName, servicio: serviceName || "", fecha: formatDateLong(appt.dateKey), hora: appt.start,
  });
  const askLink = waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}` : null;

  async function save(nextPaid) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const fields = { depositPaid: nextPaid, depositAmount: Math.max(0, Number(amount) || 0) };
      await updateAppointment(appt.id, fields);
      updateBookingDeposit(appt.clientPhone, appt.id, fields);
      setPaid(nextPaid);
    } catch (e) {
      console.error("[seña] No se pudo guardar:", e);
      setError("No se pudo guardar la seña. Probá de nuevo.");
    }
    setSaving(false);
  }

  return (
    <div style={{ background: paid ? "#EBF3E6" : "#F5E8CF", border: `1.5px solid ${paid ? "#B9CDA9" : "#E2C88E"}`, borderRadius: 10, padding: "10px 12px", margin: "6px 0 14px", fontSize: 13 }}>
      <div style={{ fontWeight: 700, color: paid ? "#4A5A40" : "#8A6A20" }}>
        {paid ? `Seña pagada · ${formatPrice(Number(amount) || 0)}` : "Sin seña"}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
        <span style={{ color: "#6A6055" }}>$</span>
        <input type="number" inputMode="numeric" min="0" style={{ ...styles.input, flex: 1, margin: 0 }} value={amount} onChange={e => setAmount(e.target.value)} aria-label="Monto de la seña" />
        <button type="button" disabled={saving} onClick={() => save(true)}
          style={{ ...styles.saveBtn, width: "auto", padding: "0 14px", margin: 0, opacity: saving ? 0.5 : 1 }}>
          {paid ? "Actualizar" : "Seña pagada"}
        </button>
      </div>
      <div style={{ display: "flex", gap: 14, marginTop: 8 }}>
        {!paid && askLink && (
          <a href={askLink} target="_blank" rel="noopener noreferrer" style={{ color: "#B5654A", fontWeight: 600, textDecoration: "none" }}>
            Pedir seña por WhatsApp
          </a>
        )}
        {paid && (
          <button type="button" disabled={saving} onClick={() => save(false)} style={{ background: "none", border: "none", padding: 0, color: "#8A8275", cursor: "pointer", fontSize: 13 }}>
            Desmarcar
          </button>
        )}
      </div>
      {error && <div style={{ color: "#A6483A", marginTop: 6 }}>{error}</div>}
    </div>
  );
}

function ReferralSection({ appt, clients, amount }) {
  const [referrerId, setReferrerId] = useState("");
  const [creditedId, setCreditedId] = useState(appt.referrerClientId || null);
  const [saving, setSaving] = useState(false);

  const firstWord = appt.referredByName.trim().split(/\s+/)[0].toLowerCase();
  const candidates = clients
    .filter(c => c.id !== appt.clientId)
    .map(c => ({ ...c, matches: c.name.toLowerCase().includes(firstWord) }))
    .sort((a, b) => (b.matches - a.matches) || a.name.localeCompare(b.name));
  const credited = creditedId ? clients.find(c => c.id === creditedId) : null;

  async function credit() {
    const referrer = clients.find(c => c.id === referrerId);
    if (!referrer || saving) return;
    setSaving(true);
    try {
      await setReferralCredit(referrer.id, (referrer.referralCredit || 0) + amount);
      await updateAppointment(appt.id, { referrerClientId: referrer.id });
      setCreditedId(referrer.id);
    } catch (e) {
      console.error("[referidos] No se pudo acreditar:", e);
    }
    setSaving(false);
  }

  return (
    <div style={{ background: "#F7EDE6", border: "1.5px solid #D9B5A3", borderRadius: 10, padding: "10px 12px", margin: "6px 0 14px", fontSize: 13 }}>
      <div style={{ fontWeight: 700, color: "#2A2622" }}>Recomendado por: {appt.referredByName}</div>
      {credited ? (
        <div style={{ color: "#3D5430", marginTop: 4 }}>Crédito de {formatPrice(amount)} acreditado a {credited.name}.</div>
      ) : appt.status !== "completado" ? (
        <div style={{ color: "#8A8275", marginTop: 4 }}>Cuando el turno esté completado vas a poder acreditarle {formatPrice(amount)} a quien lo recomendó.</div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <select style={{ ...styles.input, flex: 1, margin: 0 }} value={referrerId} onChange={e => setReferrerId(e.target.value)}>
            <option value="">Elegí el cliente…</option>
            {candidates.map(c => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}
          </select>
          <button type="button" disabled={!referrerId || saving} onClick={credit}
            style={{ ...styles.saveBtn, width: "auto", padding: "0 14px", margin: 0, opacity: !referrerId || saving ? 0.5 : 1 }}>
            Acreditar {formatPrice(amount)}
          </button>
        </div>
      )}
    </div>
  );
}

function ApptFormModal({ services, clients, appointments = [], combos = [], initial, prefill, onClose, onSave, onDelete, onStatusChange, onDuplicate, businessInfo, locations = [] }) {
  const base = initial || {
    dateKey: prefill?.dateKey || dateKey(new Date()),
    start: prefill?.start || "10:00",
    serviceId: prefill?.serviceId || services[0]?.id || "",
    clientName: prefill?.clientName || "",
    clientPhone: prefill?.clientPhone || "",
    notes: prefill?.notes || "",
  };
  const [dateVal, setDateVal] = useState(base.dateKey);
  const [start, setStart] = useState(base.start);
  const [serviceId, setServiceId] = useState(base.serviceId);
  const [clientName, setClientName] = useState(base.clientName);
  const [clientPhone, setClientPhone] = useState(base.clientPhone || "");
  const [notes, setNotes] = useState(base.notes || "");
  const [discount, setDiscount] = useState(base.discount || 0);
  const [useCombo, setUseCombo] = useState(!!base.comboId);
  const [showClientList, setShowClientList] = useState(false);
  const [showClientQuickView, setShowClientQuickView] = useState(false);
  const [showDateCalendar, setShowDateCalendar] = useState(false);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [depositPaid, setDepositPaid] = useState(false);
  const [depositAmount, setDepositAmount] = useState(null);
  const [saving, setSaving] = useState(false);
  const fromAvailabilityId = initial?.fromAvailabilityId || prefill?.fromAvailabilityId || null;
  const [locationId, setLocationId] = useState(initial?.locationId || prefill?.locationId || locations[0]?.id || null);
  const location = locations.find(l => l.id === locationId) || null;
  const formValues = JSON.stringify([dateVal, start, serviceId, clientName, clientPhone, notes, Number(discount) || 0, locationId]);
  const [savedValues] = useState(formValues);
  const visibleServices = services.filter(s => s.id === serviceId || serviceAtLocation(s, locations.length > 1 ? locationId : null));

  const svc = services.find(s => s.id === serviceId);
  const currentPrice = servicePrice(svc, locationId);
  const svcPrice = initial
    ? editedApptPrice(initial, { serviceId, locationId }, currentPrice, locations[0]?.id || null)
    : currentPrice;
  const end = svc ? minutesToTime(timeToMinutes(start) + svc.duration) : start;

  const availableCombo = combos.find(c =>
    c.status === "active" && c.sessionsRemaining > 0 && c.serviceId === serviceId &&
    clientPhone.trim() && (c.clientPhone || "").replace(/[^\d]/g, "") === clientPhone.replace(/[^\d]/g, "")
  );

  const matchedClient = clients.find(c => {
    if (clientPhone.trim()) {
      return (c.phone || "").replace(/[^\d]/g, "") === clientPhone.replace(/[^\d]/g, "") && clientPhone.replace(/[^\d]/g, "");
    }
    return c.name.trim().toLowerCase() === clientName.trim().toLowerCase();
  });

  // Solo en turnos nuevos: al editar uno existente se respeta el descuento ya guardado.
  const vipDiscount = !initial && matchedClient
    ? applyClientDiscount(svcPrice, matchedClient.discounts, serviceId).discountAmount
    : 0;
  useEffect(() => {
    if (!initial) setDiscount(vipDiscount);
  }, [vipDiscount]);

  const clientSearchDigits = clientName.replace(/[^\d]/g, "");
  const filteredClients = clients.filter(c => {
    if (!clientName.length) return false;
    const nameMatch = c.name.toLowerCase().includes(clientName.toLowerCase());
    const phoneMatch = clientSearchDigits.length >= 3 &&
      (c.phone || "").replace(/[^\d]/g, "").includes(clientSearchDigits);
    return nameMatch || phoneMatch;
  }).slice(0, 5);

  const paidByCombo = !initial && useCombo && !!availableCombo;
  const depositValue = depositAmount ?? String(defaultDepositAmount({ price: svcPrice, discount: Number(discount) || 0 }));

  async function submit(nextStatus) {
    if (saving) return;
    if (!clientName.trim() || !serviceId || !start) {
      if (nextStatus) window.alert("Completá el cliente, la hora y el servicio para guardar los cambios.");
      return;
    }
    setSaving(true);
    try {
      await onSave(formData(), nextStatus);
    } finally {
      setSaving(false);
    }
  }

  function handleStatusClick(status) {
    if (saving) return;
    if (formValues === savedValues) onStatusChange(status);
    else submit(status);
  }

  function formData() {
    return {
      dateKey: dateVal, start, end, serviceId, clientName, clientPhone, notes,
      price: paidByCombo ? 0 : svcPrice,
      discount: paidByCombo ? 0 : (Number(discount) || 0),
      ...(location ? locationSnapshot(location) : {}),
      ...(paidByCombo ? { paidByCombo: true, comboId: availableCombo.id } : {}),
      ...(fromAvailabilityId ? { fromAvailabilityId } : {}),
      ...(!initial && repeatWeeks > 1 ? { repeatWeeks } : {}),
      ...(!initial && depositPaid && !paidByCombo ? { depositPaid: true, depositAmount: Math.max(0, Number(depositValue) || 0) } : {}),
    };
  }

  function whatsappLink() {
    const waPhone = formatPhoneForWhatsapp(clientPhone);
    if (!waPhone) return null;
    const template = businessInfo?.msgConfirmacion || "Hola {nombre}! Te confirmo tu turno de {servicio} el {fecha} a las {hora} hs en {direccion}. ¡Te espero!";
    const msg = template
      .replace("{nombre}", clientName)
      .replace("{servicio}", svc?.name || "")
      .replace("{fecha}", formatDateLong(dateVal))
      .replace("{hora}", start)
      .replace("{direccion}", location?.address || appointmentAddress(initial, businessInfo));
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  }
  const waLink = whatsappLink();
  const supportsContactPicker = typeof navigator !== "undefined" && "contacts" in navigator && "ContactsManager" in window;

  async function pickContact() {
    try {
      // Modo múltiple a propósito: en algunos Samsung el modo de a uno no deja marcar el contacto.
      const [contact] = await navigator.contacts.select(["name", "tel"], { multiple: true });
      if (!contact) { window.alert(CONTACT_NOT_MARKED_MSG); return; }
      if (contact.name?.[0]) setClientName(contact.name[0]);
      if (contact.tel?.[0]) setClientPhone(contact.tel[0]);
      setShowClientList(false);
    } catch (e) {
      console.error("[pickContact] falló:", e);
      window.alert(`No se pudo importar el contacto (${e?.message})`);
    }
  }

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <form style={styles.modal} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); submit(); }}>
        <div style={styles.modalHeader}>
          <h3 style={styles.modalTitle}>{initial ? "Editar turno" : "Nuevo turno"}</h3>
          <button type="button" style={styles.iconBtn} onClick={onClose}><X size={18} /></button>
        </div>

        {initial && (initial.createdAt || isGiftCardAppt(initial)) && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "#8A8275", margin: "-4px 0 10px" }}>
            {initial.createdAt && <span>Reservó el {formatBookedAt(initial.createdAt)}</span>}
            {isGiftCardAppt(initial) && <span style={{ fontSize: 11, background: "#EBF3E6", color: "#4A5A40", borderRadius: 6, padding: "1px 7px", fontWeight: 700 }}>🎁 Gift Card</span>}
          </div>
        )}

        {initial && (
          <div style={styles.statusRow}>
            {Object.entries(STATUS).map(([key, val]) => (
              <button
                type="button"
                key={key}
                disabled={saving}
                onClick={() => handleStatusClick(key)}
                style={{
                  ...styles.statusChip,
                  ...(initial.status === key ? { background: val.color, color: "#fff", borderColor: val.color } : {}),
                }}
              >
                {val.label}
              </button>
            ))}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <label style={styles.fieldLabel}>Cliente</label>
          <div style={{ display: "flex", gap: 4 }}>
            {matchedClient && (
              <button type="button" style={styles.iconBtn} onClick={() => setShowClientQuickView(true)} title="Ver ficha del cliente">
                <User size={18} />
              </button>
            )}
            {supportsContactPicker && (
              <button type="button" style={styles.iconBtn} onClick={pickContact} title="Elegir de contactos">
                <Contact size={18} />
              </button>
            )}
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <input
            style={styles.input}
            value={clientName}
            onChange={e => { setClientName(e.target.value); setShowClientList(true); }}
            onFocus={() => setShowClientList(true)}
            placeholder="Nombre del cliente"
            autoComplete="off"
          />
          {showClientList && filteredClients.length > 0 && (
            <div style={styles.suggestList}>
              {filteredClients.map(c => (
                <button
                  type="button"
                  key={c.id}
                  style={styles.suggestItem}
                  onClick={() => { setClientName(c.name); setClientPhone(c.phone || ""); setShowClientList(false); }}
                >
                  {c.name} {c.phone ? <span style={{ color: "#8A8275" }}>· {c.phone}</span> : null}
                </button>
              ))}
            </div>
          )}
        </div>

        <label style={styles.fieldLabel}>Teléfono (WhatsApp)</label>
        <input style={styles.input} value={clientPhone} onChange={e => setClientPhone(e.target.value)} placeholder="11 1234 5678" />

        {matchedClient && <TurnoAnamnesisSection client={matchedClient} />}

        <div style={styles.fieldRow}>
          <div style={{ flex: 1 }}>
            <label style={styles.fieldLabel}>Fecha</label>
            <button
              type="button"
              style={{ ...styles.input, textAlign: "left", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}
              onClick={() => setShowDateCalendar(v => !v)}
            >
              <span>{formatDateShort(dateVal)}</span>
              <CalendarPlus size={15} color="#8A8275" />
            </button>
          </div>
          <div style={{ flex: 1 }}>
            <label style={styles.fieldLabel}>Hora</label>
            <input type="time" style={styles.input} value={start} onChange={e => setStart(e.target.value)} required />
          </div>
        </div>
        {showDateCalendar && (
          <div style={{ marginTop: 8, marginBottom: 4 }}>
            <MiniCalendar
              selectedDateKey={dateVal}
              onSelectDate={(dKey) => { setDateVal(dKey); setShowDateCalendar(false); }}
            />
          </div>
        )}

        <LocationPicker locations={locations} value={locationId} onChange={setLocationId} />

        <label style={styles.fieldLabel}>Servicio</label>
        <div style={styles.serviceChips}>
          {visibleServices.map(s => (
            <button
              type="button"
              key={s.id}
              onClick={() => setServiceId(s.id)}
              style={{
                ...styles.serviceChip,
                ...(serviceId === s.id ? { background: s.color, color: "#EFE9DF", borderColor: s.color } : {}),
              }}
            >
              {s.name} <span style={{ opacity: 0.75 }}>· {s.duration}min{servicePrice(s, locationId) ? ` · ${formatPrice(servicePrice(s, locationId))}` : ""}</span>
            </button>
          ))}
        </div>
        <div style={styles.endTimeNote}>Finaliza a las {end}</div>

        {!initial && availableCombo && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0", fontSize: 13, color: "#2A2622", cursor: "pointer" }}>
            <input type="checkbox" checked={useCombo} onChange={e => setUseCombo(e.target.checked)} />
            📦 Usar combo (quedan {availableCombo.sessionsRemaining}, vence {new Date(availableCombo.expiresAt).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })})
          </label>
        )}

        {initial?.paidByCombo && (
          <div style={{ background: "#EBF3E6", border: "1.5px solid #6E7F5C", borderRadius: 10, padding: "8px 12px", margin: "10px 0", fontSize: 13, fontWeight: 600, color: "#3D5430" }}>
            📦 Este turno se paga con un combo de sesiones
          </div>
        )}

        <label style={styles.fieldLabel}>Descuento / Recargo ($)</label>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ display: "flex", border: "1.5px solid #D0C5B4", borderRadius: 10, overflow: "hidden" }}>
            <button
              type="button"
              onClick={() => setDiscount(d => -Math.abs(d))}
              style={{
                padding: "0 14px", border: "none", cursor: "pointer", fontWeight: 700,
                ...(Number(discount) <= 0 ? { background: "#A6483A", color: "#fff" } : { background: "#fff", color: "#5A5248" }),
              }}
            >Recargo</button>
            <button
              type="button"
              onClick={() => setDiscount(d => Math.abs(d))}
              style={{
                padding: "0 14px", border: "none", cursor: "pointer", fontWeight: 700,
                ...(Number(discount) > 0 ? { background: "#6E7F5C", color: "#fff" } : { background: "#fff", color: "#5A5248" }),
              }}
            >Descuento</button>
          </div>
          <input
            type="number"
            min="0"
            style={{ ...styles.input, flex: 1 }}
            value={Math.abs(discount) || ""}
            onChange={e => setDiscount(Number(discount) < 0 ? -Math.abs(e.target.value) : Math.abs(e.target.value))}
            placeholder="0"
          />
        </div>
        {svc && (
          <div style={styles.endTimeNote}>
            Precio: {formatPrice(svcPrice)}
            {Number(discount) !== 0
              ? ` ${Number(discount) > 0 ? "−" : "+"} ${formatPrice(Math.abs(Number(discount)))} = ${formatPrice(getAppointmentPrice({ price: svcPrice, discount }, svc))}`
              : ""}
            {vipDiscount > 0 && Number(discount) === vipDiscount ? " (descuento VIP)" : ""}
          </div>
        )}

        {initial?.referralCreditApplied > 0 && (
          <div style={{ fontSize: 12.5, color: "#3D5430", margin: "6px 0 10px" }}>
            Incluye {formatPrice(initial.referralCreditApplied)} de crédito por recomendar.
          </div>
        )}

        {initial?.id && depositApplies(initial) && <DepositSection appt={initial} businessInfo={businessInfo} serviceName={svc?.name} />}

        {!initial && !paidByCombo && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, margin: "6px 0 10px" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, fontSize: 13.5, fontWeight: 600, color: "#2A2622", cursor: "pointer" }}>
              <input type="checkbox" checked={depositPaid} onChange={e => setDepositPaid(e.target.checked)} />
              Seña pagada
            </label>
            {depositPaid && (
              <>
                <span style={{ color: "#6A6055" }}>$</span>
                <input type="number" inputMode="numeric" min="0" style={{ ...styles.input, width: 130, margin: 0 }} value={depositValue} onChange={e => setDepositAmount(e.target.value)} aria-label="Monto de la seña" />
              </>
            )}
          </div>
        )}

        {initial?.referredByName && getReferralAmount(businessInfo) > 0 && <ReferralSection appt={initial} clients={clients} amount={getReferralAmount(businessInfo)} />}

        {!initial && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <label style={{ ...styles.fieldLabel, margin: 0, flex: 1 }}>Repetir semanalmente</label>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button type="button" onClick={() => setRepeatWeeks(w => Math.max(1, w - 1))} style={{ width: 28, height: 28, borderRadius: 8, border: "1.5px solid #D0C5B4", background: "#fff", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
              <span style={{ minWidth: 60, textAlign: "center", fontSize: 13.5, fontWeight: 600 }}>{repeatWeeks === 1 ? "No" : `${repeatWeeks} veces`}</span>
              <button type="button" onClick={() => setRepeatWeeks(w => Math.min(52, w + 1))} style={{ width: 28, height: 28, borderRadius: 8, border: "1.5px solid #D0C5B4", background: "#fff", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
            </div>
          </div>
        )}

        <label style={styles.fieldLabel}>Notas</label>
        <textarea style={{ ...styles.input, minHeight: 60, resize: "vertical" }} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Zona a trabajar, contracturas, preferencias…" />

        {waLink && (
          <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.waBtn}>
            <MessageCircle size={16} /> Enviar confirmación por WhatsApp
          </a>
        )}

        <div style={styles.modalActions}>
          {onDelete && (
            <button type="button" style={styles.deleteBtn} onClick={onDelete}>
              <Trash2 size={16} /> Eliminar
            </button>
          )}
          {onDuplicate && (
            <button type="button" style={styles.duplicateBtn} onClick={onDuplicate}>
              <Copy size={16} /> Duplicar
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button type="button" style={styles.cancelBtn} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={saving} style={{ ...styles.saveBtn, opacity: saving ? 0.5 : 1 }}>
            <Check size={16} /> {initial ? "Guardar" : "Crear turno"}
          </button>
        </div>
      </form>
      {showClientQuickView && matchedClient && (
        <div onClick={e => e.stopPropagation()}>
          <ClientQuickViewModal
            client={matchedClient}
            appointments={appointments}
            services={services}
            onClose={() => setShowClientQuickView(false)}
          />
        </div>
      )}
    </div>
  );
}

function ExportDisponibilidadModal({ availability, appointments, businessInfo, locations = [], onClose }) {
  const [days, setDays] = useState(7);
  const [locationId, setLocationId] = useState(locations[0]?.id || null);
  const location = locations.find(l => l.id === locationId) || null;
  const inLocation = (s) => locations.length < 2 || slotLocationId(s, locations) === locationId;
  const [generating, setGenerating] = useState(false);

  const today = new Date();
  const todayKey = dateKey(today);

  // Calcular cupos libres para los próximos N días
  function getOpenSlots() {
    const result = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(today, i);
      const dKey = dateKey(d);
      const dayAvail = availability.filter(s => s.dateKey === dKey && inLocation(s));
      if (dayAvail.length === 0) continue;
      const open = dayAvail
        .flatMap(franja => freeRanges(franja).map(r => ({ ...franja, start: minutesToTime(r.start), end: minutesToTime(r.end) })))
        .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
      if (open.length > 0) result.push({ dKey, d, slots: open });
    }
    return result;
  }

  function exportImage() {
    setGenerating(true);
    const openDays = getOpenSlots();
    const W = 800;
    const PADDING = 40;
    const ROW_H = 44;
    const DAY_HEADER_H = 52;
    const HEADER_H = 100;
    const FOOTER_H = 60;

    const totalRows = openDays.reduce((sum, d) => sum + d.slots.length, 0);
    const H = HEADER_H + openDays.length * DAY_HEADER_H + totalRows * ROW_H + FOOTER_H + PADDING;

    const canvas = document.createElement("canvas");
    canvas.width = W * 2;
    canvas.height = H * 2;
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);

    // Fondo
    ctx.fillStyle = "#EFE9DF";
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = "#2A2622";
    ctx.fillRect(0, 0, W, HEADER_H);
    ctx.fillStyle = "#EFE9DF";
    ctx.font = "bold 26px Georgia, serif";
    ctx.fillText(businessInfo?.name || "", PADDING, 42);
    ctx.font = "16px Arial, sans-serif";
    ctx.fillStyle = "#B5654A";
    ctx.fillText("Turnos disponibles", PADDING, 68);
    const rangeLabel = days === 1 ? "Hoy" : `Próximos ${days} días`;
    ctx.fillStyle = "rgba(239,233,223,0.55)";
    ctx.font = "13px Arial, sans-serif";
    ctx.fillText(locations.length > 1 && location ? `${rangeLabel} · ${location.name}${location.address ? ` (${location.address})` : ""}` : rangeLabel, PADDING, 88);

    let y = HEADER_H + 16;

    if (openDays.length === 0) {
      ctx.fillStyle = "#8A8275";
      ctx.font = "16px Arial, sans-serif";
      ctx.fillText("Sin horarios disponibles para este período.", PADDING, y + 30);
    }

    for (const { dKey, d, slots } of openDays) {
      // Día
      const dayName = DAY_NAMES[d.getDay()];
      const monthName = MONTH_NAMES[d.getMonth()];
      ctx.fillStyle = "#B5654A";
      ctx.font = "bold 15px Arial, sans-serif";
      ctx.fillText(`${dayName} ${d.getDate()} de ${monthName}`.toUpperCase(), PADDING, y + 20);
      // línea
      ctx.strokeStyle = "#D0C5B4";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PADDING, y + 30);
      ctx.lineTo(W - PADDING, y + 30);
      ctx.stroke();
      y += DAY_HEADER_H;

      for (const slot of slots) {
        // pill de horario
        ctx.fillStyle = "#fff";
        roundRect(ctx, PADDING, y + 4, 160, ROW_H - 10, 10);
        ctx.fillStyle = "#2A2622";
        ctx.font = "bold 15px Arial, sans-serif";
        ctx.fillText(`${slot.start} – ${slot.end}`, PADDING + 14, y + ROW_H / 2 + 5);
        y += ROW_H;
      }
      y += 8;
    }

    // Footer
    ctx.fillStyle = "#8A8275";
    ctx.font = "12px Arial, sans-serif";
    ctx.fillText("Reservas: " + (businessInfo?.whatsapp ? `WhatsApp ${businessInfo.whatsapp}` : businessInfo?.name || ""), PADDING, H - 24);

    const link = document.createElement("a");
    link.download = `disponibilidad-${todayKey}${locations.length > 1 && location ? "-" + location.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : ""}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    setGenerating(false);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }

  const openDays = getOpenSlots();

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={{ ...styles.modal, maxHeight: "80vh", overflowY: "auto" }} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h3 style={styles.modalTitle}>Exportar disponibilidad</h3>
          <button type="button" style={styles.iconBtn} onClick={onClose}><X size={18} /></button>
        </div>

        <LocationPicker locations={locations} value={locationId} onChange={setLocationId} />

        <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0" }}>
          <label style={{ ...styles.fieldLabel, margin: 0, flex: 1 }}>Cantidad de días</label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" onClick={() => setDays(d => Math.max(1, d - 1))} style={{ width: 28, height: 28, borderRadius: 8, border: "1.5px solid #D0C5B4", background: "#fff", fontSize: 16, cursor: "pointer" }}>−</button>
            <span style={{ minWidth: 28, textAlign: "center", fontWeight: 700, fontSize: 15 }}>{days}</span>
            <button type="button" onClick={() => setDays(d => Math.min(7, d + 1))} style={{ width: 28, height: 28, borderRadius: 8, border: "1.5px solid #D0C5B4", background: "#fff", fontSize: 16, cursor: "pointer" }}>+</button>
          </div>
        </div>

        <div style={{ background: "#fff", borderRadius: 12, padding: "12px 16px", marginBottom: 16, minHeight: 60 }}>
          {openDays.length === 0
            ? <p style={{ color: "#8A8275", fontSize: 13, margin: 0 }}>Sin horarios disponibles para los próximos {days} días.</p>
            : openDays.map(({ dKey, d, slots }) => (
              <div key={dKey} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#B5654A", textTransform: "uppercase", marginBottom: 4 }}>
                  {DAY_NAMES[d.getDay()]} {d.getDate()} de {MONTH_NAMES[d.getMonth()]}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {slots.map(s => (
                    <span key={s.id} style={{ background: "#EFE9DF", border: "1px solid #D0C5B4", borderRadius: 8, padding: "3px 10px", fontSize: 13, fontWeight: 600 }}>{s.start}–{s.end}</span>
                  ))}
                </div>
              </div>
            ))
          }
        </div>

        <button
          style={{ ...styles.saveBtn, width: "100%", justifyContent: "center", opacity: openDays.length === 0 ? 0.5 : 1 }}
          onClick={exportImage}
          disabled={generating || openDays.length === 0}
        >
          <Share2 size={16} /> {generating ? "Generando…" : "Descargar imagen"}
        </button>
      </div>
    </div>
  );
}
