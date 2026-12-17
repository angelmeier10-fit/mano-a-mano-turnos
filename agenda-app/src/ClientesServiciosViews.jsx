import React, { useState, useEffect } from "react";
import { ChevronLeft, Trash2, User, FileText, Star, MessageCircle, Plus, Check, Pencil, UserPlus, ChevronDown, ChevronUp, X } from "lucide-react";
import { formatPrice, getAppointmentPrice, STATUS, formatPhoneForWhatsapp, formatDateLong, formatDateShort, clientHistory, clientStats, isHttpsUrl, groupServicesByCategory, DEFAULT_BUSINESS_INFO, cancellationsAndNoShows } from "../../shared/helpers";
import { getAppointmentHistory, getAllAppointmentHistory, subscribeClientSessions, addClientSession, updateClientSession, deleteClientSession, createCombo, deleteCombo, activateCombo, updateCombo } from "../../shared/firestoreApi";
import { Package } from "lucide-react";
import styles from "../../shared/styles";

const SESION_FIELDS = [
  { key: "zones",        label: "Zonas trabajadas"          },
  { key: "techniques",   label: "Técnicas aplicadas"        },
  { key: "observations", label: "Observaciones / evolución" },
  { key: "nextGoals",    label: "Próximos objetivos"        },
];

const EMPTY_SESION = { date: "", appointmentId: null, zones: "", techniques: "", observations: "", nextGoals: "" };

function SessionesSection({ client, history }) {
  const [sessions, setSessions] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_SESION);
  const [editingId, setEditingId] = useState(null);

  useEffect(() => {
    const unsub = subscribeClientSessions(client.id, setSessions);
    return unsub;
  }, [client.id]);

  function openNew(prefill = {}) {
    setDraft({ ...EMPTY_SESION, ...prefill });
    setEditingId(null);
    setFormOpen(true);
  }
  function openEdit(s) {
    setDraft({ date: s.date, appointmentId: s.appointmentId, zones: s.zones, techniques: s.techniques, observations: s.observations, nextGoals: s.nextGoals });
    setEditingId(s.id);
    setFormOpen(true);
  }
  async function save() {
    if (!draft.date) return;
    if (editingId) {
      await updateClientSession(client.id, editingId, draft);
    } else {
      await addClientSession(client.id, draft);
    }
    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_SESION);
  }
  async function remove(sessionId) {
    await deleteClientSession(client.id, sessionId);
    if (expanded === sessionId) setExpanded(null);
  }

  const sessionsByAppt = new Set(sessions.filter(s => s.appointmentId).map(s => s.appointmentId));
  const completedWithoutNotes = history.filter(h => h.status === "completado" && !sessionsByAppt.has(h.id));

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0" }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#2A2622" }}>
          Seguimiento de sesiones{sessions.length > 0 ? ` (${sessions.length})` : ""}
        </span>
        <button style={styles.saveBtn} onClick={() => openNew()}>
          <Plus size={14} /> Nueva sesión
        </button>
      </div>

      {formOpen && (
        <div style={{ background: "#E8E2D8", borderRadius: 10, padding: 14, marginBottom: 12 }}>
          <div style={{ marginBottom: 10 }}>
            <label style={styles.fieldLabel}>Fecha</label>
            <input
              type="date"
              style={styles.input}
              value={draft.date}
              onChange={e => setDraft(d => ({ ...d, date: e.target.value }))}
            />
          </div>
          {SESION_FIELDS.map(f => (
            <div key={f.key} style={{ marginBottom: 10 }}>
              <label style={styles.fieldLabel}>{f.label}</label>
              <textarea
                style={{ ...styles.input, minHeight: 55, resize: "vertical" }}
                value={draft[f.key]}
                onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))}
              />
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button style={styles.cancelBtn} onClick={() => { setFormOpen(false); setEditingId(null); setDraft(EMPTY_SESION); }}>Cancelar</button>
            <button style={styles.saveBtn} onClick={save} disabled={!draft.date}><Check size={15} /> Guardar</button>
          </div>
        </div>
      )}

      {sessions.length === 0 && !formOpen && (
        <p style={styles.emptyMsg}>Sin registros de sesiones todavía.</p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {sessions.map(s => {
          const isOpen = expanded === s.id;
          const linkedAppt = history.find(h => h.id === s.appointmentId);
          return (
            <div key={s.id} style={{ background: "#E8E2D8", borderRadius: 10, overflow: "hidden" }}>
              <button
                style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "none",
                  border: "none", cursor: "pointer", padding: "10px 14px", textAlign: "left" }}
                onClick={() => setExpanded(isOpen ? null : s.id)}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#2A2622" }}>
                    {s.date
                      ? new Date(s.date + "T00:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })
                      : "Sin fecha"}
                  </div>
                  {s.zones && <div style={{ fontSize: 12, color: "#6A6055", marginTop: 2 }}>{s.zones}</div>}
                </div>
                {s.appointmentId && (
                  <span style={{ fontSize: 11, background: "#6E7F5C", color: "#EFE9DF", borderRadius: 6, padding: "2px 7px" }}>Turno</span>
                )}
                {isOpen ? <ChevronUp size={14} color="#8A7E70" /> : <ChevronDown size={14} color="#8A7E70" />}
              </button>

              {isOpen && (
                <div style={{ padding: "0 14px 14px" }}>
                  {linkedAppt && (
                    <div style={{ fontSize: 12, color: "#6E7F5C", marginBottom: 8 }}>
                      Turno: {linkedAppt.dateKey} · {linkedAppt.start} hs
                    </div>
                  )}
                  {SESION_FIELDS.filter(f => s[f.key]?.trim()).map(f => (
                    <div key={f.key} style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 11, color: "#8A7E70", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{f.label}</div>
                      <div style={{ fontSize: 13, color: "#2A2622", marginTop: 2 }}>{s[f.key]}</div>
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button style={styles.cancelBtn} onClick={() => openEdit(s)}><Pencil size={13} /> Editar</button>
                    <button style={{ ...styles.deleteBtn, padding: "6px 12px", fontSize: 12 }} onClick={() => remove(s.id)}><Trash2 size={13} /> Eliminar</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {completedWithoutNotes.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, color: "#8A7E70", marginBottom: 6 }}>Agregar notas a turnos completados:</div>
          {completedWithoutNotes.map(h => (
            <button
              key={h.id}
              style={{ display: "flex", alignItems: "center", gap: 6, background: "none",
                border: "1px solid #C8C0B4", borderRadius: 8, padding: "6px 12px",
                cursor: "pointer", fontSize: 12, color: "#2A2622", marginBottom: 6 }}
              onClick={() => openNew({ date: h.dateKey, appointmentId: h.id })}
            >
              <Plus size={12} />
              {new Date(h.dateKey + "T00:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })} · {h.start} hs
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// En Android, después de elegir en la libreta aparece "Compartir un contacto" de Chrome,
// donde hay que volver a marcar el contacto; si no, llega una lista vacía.
export const CONTACT_NOT_MARKED_MSG = "No llegó ningún contacto. En la pantalla \"Compartir un contacto\", tocá el nombre hasta que aparezca el tilde y después tocá \"Listo\".";

export const ANAMNESIS_FIELDS = [
  { key: "birthDate",          label: "Fecha de nacimiento",     type: "input"    },
  { key: "occupation",         label: "Ocupación",               type: "input"    },
  { key: "consultationReason", label: "Motivo de consulta",      type: "textarea" },
  { key: "medicalHistory",     label: "Antecedentes médicos",    type: "textarea" },
  { key: "currentMedication",  label: "Medicación actual",       type: "textarea" },
  { key: "painZones",          label: "Zonas de dolor o tensión",type: "textarea" },
  { key: "contraindications",  label: "Contraindicaciones",      type: "textarea" },
  { key: "generalNotes",       label: "Observaciones generales", type: "textarea" },
];

function AnamnesisSection({ client, onUpdateClient }) {
  const hasData = client.anamnesis && Object.values(client.anamnesis).some(v => v?.trim());
  const [open, setOpen] = useState(hasData);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(client.anamnesis || {});

  function save() {
    onUpdateClient(client.id, { anamnesis: draft, anamnesisUpdatedAt: Date.now() });
    setEditing(false);
  }
  function cancel() {
    setDraft(client.anamnesis || {});
    setEditing(false);
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <button
        style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none",
          cursor: "pointer", padding: "8px 0", color: "#2A2622", fontSize: 13, fontWeight: 600, width: "100%" }}
        onClick={() => { if (!editing) setOpen(v => !v); }}
      >
        <span style={{ flex: 1, textAlign: "left" }}>Anamnesis</span>
        {!editing && (open ? <ChevronUp size={15} /> : <ChevronDown size={15} />)}
      </button>

      {open && (
        <div style={{ background: "#E8E2D8", borderRadius: 10, padding: 14 }}>
          {editing ? (
            <>
              {ANAMNESIS_FIELDS.map(f => (
                <div key={f.key} style={{ marginBottom: 10 }}>
                  <label style={styles.fieldLabel}>{f.label}</label>
                  {f.type === "textarea" ? (
                    <textarea
                      style={{ ...styles.input, minHeight: 60, resize: "vertical" }}
                      value={draft[f.key] || ""}
                      onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))}
                    />
                  ) : (
                    <input
                      style={styles.input}
                      value={draft[f.key] || ""}
                      onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <button style={styles.cancelBtn} onClick={cancel}>Cancelar</button>
                <button style={styles.saveBtn} onClick={save}><Check size={15} /> Guardar</button>
              </div>
            </>
          ) : (
            <>
              {!hasData ? (
                <p style={{ ...styles.emptyMsg, marginBottom: 10 }}>Sin datos cargados todavía.</p>
              ) : (
                ANAMNESIS_FIELDS.filter(f => client.anamnesis?.[f.key]?.trim()).map(f => (
                  <div key={f.key} style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 11, color: "#8A7E70", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em" }}>{f.label}</div>
                    <div style={{ fontSize: 13, color: "#2A2622", marginTop: 2 }}>{client.anamnesis[f.key]}</div>
                  </div>
                ))
              )}
              <button
                style={{ ...styles.saveBtn, marginTop: 4 }}
                onClick={() => { setDraft(client.anamnesis || {}); setEditing(true); }}
              >
                <Pencil size={14} /> {hasData ? "Editar" : "Completar anamnesis"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ComboSection({ client, services, combos }) {
  const [selling, setSelling] = useState(false);
  const [serviceId, setServiceId] = useState(services[0]?.id || "");
  const [sessions, setSessions] = useState(2);
  const [price, setPrice] = useState(0);

  const svc = services.find(s => s.id === serviceId);
  const clientCombos = combos.filter(c =>
    (c.clientId && c.clientId === client.id) ||
    (!c.clientId && client.phone && (c.clientPhone || "").replace(/[^\d]/g, "") === (client.phone || "").replace(/[^\d]/g, ""))
  ).sort((a, b) => b.createdAt - a.createdAt);

  function openSell() {
    setServiceId(services[0]?.id || "");
    setSessions(2);
    setPrice(services[0]?.price2 || 0);
    setSelling(true);
  }
  function pickService(id) {
    setServiceId(id);
    const s = services.find(x => x.id === id);
    setPrice(sessions === 3 ? (s?.price3 || 0) : (s?.price2 || 0));
  }
  function pickSessions(n) {
    setSessions(n);
    setPrice(n === 3 ? (svc?.price3 || 0) : (svc?.price2 || 0));
  }
  async function sell(e) {
    e.preventDefault();
    if (!serviceId || !price) return;
    try {
      await createCombo({
        clientId: client.id,
        clientName: client.name,
        clientPhone: client.phone || "",
        serviceId,
        serviceName: svc?.name || "",
        totalSessions: Number(sessions),
        pricePaid: Number(price) || 0,
        activatedAt: Date.now(),
      });
      setSelling(false);
    } catch (err) {
      console.error("[combos] No se pudo vender:", err);
      alert(err.code === "permission-denied"
        ? "No se pudo crear el combo. Revisá si tu suscripción está vencida en Negocio."
        : "No se pudo crear el combo. Probá de nuevo.");
    }
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0" }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#2A2622" }}>
          Combos{clientCombos.length > 0 ? ` (${clientCombos.length})` : ""}
        </span>
        <button style={styles.saveBtn} onClick={openSell}>
          <Package size={14} /> Vender combo
        </button>
      </div>

      {selling && (
        <form style={{ background: "#E8E2D8", borderRadius: 10, padding: 14, marginBottom: 12 }} onSubmit={sell}>
          <label style={styles.fieldLabel}>Servicio</label>
          <select style={styles.input} value={serviceId} onChange={e => pickService(e.target.value)}>
            {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Sesiones</label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={{ ...styles.cancelBtn, ...(sessions === 2 ? { background: "#6E7F5C", color: "#fff" } : {}) }} onClick={() => pickSessions(2)}>x2</button>
            <button type="button" style={{ ...styles.cancelBtn, ...(sessions === 3 ? { background: "#6E7F5C", color: "#fff" } : {}) }} onClick={() => pickSessions(3)}>x3</button>
          </div>
          <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Precio ($)</label>
          <input type="number" style={styles.input} value={price} onChange={e => setPrice(e.target.value)} min={0} step={500} />
          <p style={{ fontSize: 11, color: "#8A7E70", marginTop: 6 }}>Vence a los 60 días de hoy.</p>
          <div style={styles.modalActions}>
            <button type="button" style={styles.cancelBtn} onClick={() => setSelling(false)}>Cancelar</button>
            <button type="submit" style={styles.saveBtn}><Check size={16} /> Vender</button>
          </div>
        </form>
      )}

      {clientCombos.length === 0 && !selling && (
        <p style={styles.emptyMsg}>Sin combos vendidos todavía.</p>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {clientCombos.map(c => {
          const expired = c.expiresAt < Date.now();
          const daysLeft = Math.ceil((c.expiresAt - Date.now()) / (24 * 60 * 60 * 1000));
          return (
            <div key={c.id} style={{ background: "#E8E2D8", borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#2A2622" }}>{c.serviceName}</div>
                <div style={{ fontSize: 12, color: "#6A6055" }}>
                  {c.sessionsRemaining}/{c.totalSessions} sesiones · {formatPrice(c.pricePaid)}
                </div>
              </div>
              <span style={{
                fontSize: 11, fontWeight: 700, borderRadius: 6, padding: "2px 7px",
                background: c.status === "completed" ? "#D8D0C4" : expired ? "#F1D9D5" : daysLeft <= 7 ? "#F5E8CF" : "#EBF3E6",
                color: c.status === "completed" ? "#6A6055" : expired ? "#A6483A" : daysLeft <= 7 ? "#8A6A20" : "#4A5A40",
              }}>
                {c.status === "completed" ? "Usado" : expired ? "Vencido" : `Vence en ${daysLeft}d`}
              </span>
              <button style={styles.iconBtnGhost} onClick={() => deleteCombo(c.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ClientesView({ clients, onUpdateClient, onDeleteClient, onAddClient, appointments, services, combos = [], onOpenAppt }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [movements, setMovements] = useState([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [savingClient, setSavingClient] = useState(false);
  const canImportContact = typeof navigator !== "undefined" && !!navigator.contacts?.select;
  const [editingClient, setEditingClient] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editDiscounts, setEditDiscounts] = useState({});
  const [showFaltas, setShowFaltas] = useState(false);
  const [allHistory, setAllHistory] = useState(null);

  function openFaltas() {
    setShowFaltas(true);
    setAllHistory(null);
    getAllAppointmentHistory().then(setAllHistory);
  }

  useEffect(() => {
    if (!selected) { setMovements([]); return; }
    setMovementsLoading(true);
    getAppointmentHistory(selected.id)
      .then(setMovements)
      .catch(() => setMovements([]))
      .finally(() => setMovementsLoading(false));
  }, [selected?.id]);

  const searchDigits = search.replace(/[^\d]/g, "");
  const filtered = clients
    .filter(c => {
      const nameMatch = c.name.toLowerCase().includes(search.toLowerCase());
      const phoneMatch = searchDigits.length >= 3 &&
        (c.phone || "").replace(/[^\d]/g, "").includes(searchDigits);
      return nameMatch || phoneMatch;
    })
    .sort((a,b) => a.name.localeCompare(b.name));

  function updateNotes(id, notes) {
    onUpdateClient(id, { notes });
  }
  function deleteClient(id) {
    onDeleteClient(id);
    setSelected(null);
  }

  async function importContact() {
    try {
      // Modo múltiple a propósito: en algunos Samsung el modo de a uno no deja marcar el contacto.
      const [contact] = await navigator.contacts.select(["name", "tel"], { multiple: true });
      if (!contact) { window.alert(CONTACT_NOT_MARKED_MSG); return; }
      if (contact.name?.[0]) setNewName(contact.name[0]);
      if (contact.tel?.[0]) setNewPhone(contact.tel[0]);
    } catch (e) {
      window.alert(`No se pudo importar el contacto (${e?.message})`);
    }
  }

  async function addClient(e) {
    e.preventDefault();
    if (savingClient) return;
    if (!newName.trim()) { window.alert("Escribí el nombre del cliente."); return; }
    setSavingClient(true);
    try {
      await onAddClient(newName.trim(), newPhone.trim());
      setNewName(""); setNewPhone(""); setShowAddForm(false);
    } catch (err) {
      window.alert(err.message || "No se pudo guardar el contacto.");
    } finally {
      setSavingClient(false);
    }
  }

  function startEditClient(client) {
    setEditName(client.name || "");
    setEditPhone(client.phone || "");
    setEditDiscounts(client.discounts || {});
    setEditingClient(true);
  }

  function setServiceDiscountType(serviceId, discountType) {
    setEditDiscounts(prev => {
      if (!discountType) {
        const { [serviceId]: _omit, ...rest } = prev;
        return rest;
      }
      return { ...prev, [serviceId]: { discountType, discountValue: prev[serviceId]?.discountValue || 0 } };
    });
  }

  function setServiceDiscountValue(serviceId, discountValue) {
    setEditDiscounts(prev => ({
      ...prev,
      [serviceId]: { ...prev[serviceId], discountValue: Number(discountValue) || 0 },
    }));
  }

  function saveEditClient(e) {
    e.preventDefault();
    if (!editName.trim()) return;
    const updates = {
      name: editName.trim(),
      phone: editPhone.trim(),
      discounts: editDiscounts,
    };
    onUpdateClient(selected.id, updates);
    setSelected(s => ({ ...s, ...updates }));
    setEditingClient(false);
  }

  function downloadVCard(client) {
    const lines = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${client.name}`,
      `N:${client.name};;;;`,
    ];
    if (client.phone) lines.push(`TEL;TYPE=CELL:${client.phone}`);
    if (client.email) lines.push(`EMAIL:${client.email}`);
    lines.push("END:VCARD");
    const blob = new Blob([lines.join("\r\n")], { type: "text/vcard" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${client.name.replace(/\s+/g, "_")}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (selected) {
    const history = clientHistory(selected, appointments);
    const stats = clientStats(selected, appointments, services);
    const waLink = formatPhoneForWhatsapp(selected.phone) ? `https://wa.me/${formatPhoneForWhatsapp(selected.phone)}` : null;
    return (
      <div style={styles.viewWrap}>
        <button style={styles.backBtn} onClick={() => setSelected(null)}>
          <ChevronLeft size={16} /> Clientes
        </button>
        {editingClient ? (
          <form style={styles.newServiceForm} onSubmit={saveEditClient}>
            <label style={styles.fieldLabel}>Nombre</label>
            <input style={styles.input} value={editName} onChange={e => setEditName(e.target.value)} autoFocus />
            <label style={styles.fieldLabel}>Teléfono</label>
            <input style={styles.input} value={editPhone} onChange={e => setEditPhone(e.target.value)} />
            <label style={styles.fieldLabel}>Descuento VIP por servicio</label>
            {services.map(service => {
              const d = editDiscounts[service.id];
              return (
                <div key={service.id} style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#2A2622" }}>{service.name}</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <select
                      style={{ ...styles.input, flex: 1 }}
                      value={d?.discountType || ""}
                      onChange={e => setServiceDiscountType(service.id, e.target.value)}
                    >
                      <option value="">Sin descuento</option>
                      <option value="percent">Porcentaje (%)</option>
                      <option value="fixed">Monto fijo ($)</option>
                    </select>
                    {d?.discountType && (
                      <input
                        style={{ ...styles.input, flex: 1 }}
                        type="number"
                        min="0"
                        value={d.discountValue || ""}
                        onChange={e => setServiceDiscountValue(service.id, e.target.value)}
                        placeholder={d.discountType === "percent" ? "Ej: 10" : "Ej: 5000"}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            <div style={styles.modalActions}>
              <button type="button" style={styles.cancelBtn} onClick={() => setEditingClient(false)}>Cancelar</button>
              <button type="submit" style={styles.saveBtn}><Check size={16} /> Guardar</button>
            </div>
          </form>
        ) : (
          <div style={styles.clientDetailHeader}>
            <div style={styles.clientAvatar}><User size={20} color="#EFE9DF" /></div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 style={styles.clientDetailName}>{selected.name}</h2>
                {stats.isNew && <span style={styles.newBadge}><Star size={10} /> Nuevo</span>}
              </div>
              {selected.phone && <p style={styles.clientDetailPhone}>{selected.phone}</p>}
            </div>
            <button onClick={() => startEditClient(selected)} style={styles.waIconBtn} title="Editar datos">
              <Pencil size={17} />
            </button>
            {waLink && (
              <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.waIconBtn}>
                <MessageCircle size={17} />
              </a>
            )}
            <button onClick={() => downloadVCard(selected)} style={styles.waIconBtn} title="Guardar contacto">
              <UserPlus size={17} />
            </button>
          </div>
        )}

        {!editingClient && selected.discounts && Object.keys(selected.discounts).length > 0 && (
          <div style={{ marginBottom: 12, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#8A8275", textTransform: "uppercase" }}>Descuento VIP</span>
            {Object.entries(selected.discounts).map(([serviceId, d]) => {
              const service = services.find(s => s.id === serviceId);
              if (!service) return null;
              return (
                <span key={serviceId} style={{ fontSize: 13, color: "#2A2622" }}>
                  {service.name} · {d.discountType === "percent" ? `${d.discountValue}% off` : `${formatPrice(d.discountValue)} off`}
                </span>
              );
            })}
          </div>
        )}

        {!editingClient && selected.referralCredit > 0 && (
          <div style={{ marginBottom: 12, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#8A8275", textTransform: "uppercase" }}>Crédito por recomendar</span>
            <span style={{ fontSize: 13, color: "#2A2622" }}>{formatPrice(selected.referralCredit)} · se descuenta al completar su próximo turno</span>
          </div>
        )}

        <div style={styles.clientStatsGrid}>
          <div style={styles.clientStatBox}>
            <div style={styles.clientStatValue}>{stats.completed}</div>
            <div style={styles.clientStatLabel}>Sesiones</div>
          </div>
          <div style={styles.clientStatBox}>
            <div style={styles.clientStatValue}>{formatPrice(stats.totalSpent)}</div>
            <div style={styles.clientStatLabel}>Total gastado</div>
          </div>
          <div style={styles.clientStatBox}>
            <div style={{ ...styles.clientStatValue, color: stats.ausencias > 0 ? "#A6483A" : "#2A2622" }}>{stats.ausencias}</div>
            <div style={styles.clientStatLabel}>Inasistencias</div>
          </div>
        </div>

        <AnamnesisSection
          client={selected}
          onUpdateClient={(id, data) => { onUpdateClient(id, data); setSelected(s => ({ ...s, ...data })); }}
        />

        <label style={styles.fieldLabel}>Notas clínicas</label>
        <textarea
          style={{ ...styles.input, minHeight: 90, resize: "vertical" }}
          value={selected.notes || ""}
          onChange={e => { updateNotes(selected.id, e.target.value); setSelected({ ...selected, notes: e.target.value }); }}
          placeholder="Contracturas recurrentes, lesiones, preferencias de presión…"
        />

        <ComboSection client={selected} services={services} combos={combos} />

        <SessionesSection client={selected} history={history} />

        <label style={styles.fieldLabel}>Historial de sesiones ({history.length})</label>
        {history.length === 0 ? (
          <p style={styles.emptyMsg}>Sin sesiones registradas todavía.</p>
        ) : (
          <div style={styles.historyList}>
            {history.map(h => {
              const svc = services.find(s => s.id === h.serviceId);
              return (
                <div
                  key={h.id}
                  style={{ ...styles.historyItem, cursor: onOpenAppt ? "pointer" : "default" }}
                  onClick={() => onOpenAppt?.(h.id)}
                >
                  <div style={{ width: 4, borderRadius: 2, background: svc?.color || "#B5654A", alignSelf: "stretch" }} />
                  <div style={{ flex: 1 }}>
                    <div style={styles.historyDate}>
                      {new Date(h.dateKey + "T00:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                      {" · "}{h.start}–{h.end}
                    </div>
                    <div style={styles.historyService}>{svc?.name}{svc?.price ? ` · ${formatPrice(getAppointmentPrice(h, svc))}${h.discount ? ` (${h.discount > 0 ? "desc." : "recargo"} ${formatPrice(Math.abs(h.discount))})` : ""}` : ""}</div>
                    {h.notes && <div style={styles.historyNotes}>{h.notes}</div>}
                  </div>
                  <span style={{ ...styles.historyStatusTag, color: STATUS[h.status]?.color }}>{STATUS[h.status]?.label}</span>
                </div>
              );
            })}
          </div>
        )}

        <label style={{ ...styles.fieldLabel, marginTop: 24 }}>
          Movimientos{movements.length > 0 ? ` (${movements.length})` : ""}
        </label>
        {movementsLoading ? (
          <p style={styles.emptyMsg}>Cargando…</p>
        ) : movements.length === 0 ? (
          <p style={styles.emptyMsg}>Sin cancelaciones ni reprogramaciones registradas.</p>
        ) : (
          <div style={styles.historyList}>
            {movements.map(m => {
              const isCancelled = m.eventType === "cancelado_cliente" || m.eventType === "cancelado_profesional";
              return (
                <div key={m.id} style={styles.historyItem}>
                  <div style={{ width: 4, borderRadius: 2, alignSelf: "stretch", background: isCancelled ? "#A6483A" : "#6E7F5C" }} />
                  <div style={{ flex: 1 }}>
                    <div style={styles.historyDate}>
                      {new Date(m.happenedAt).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                      {" · "}
                      {new Date(m.happenedAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}
                    </div>
                    <div style={{ ...styles.historyService, fontWeight: 600 }}>
                      {m.eventType === "cancelado_cliente" && "El cliente canceló"}
                      {m.eventType === "cancelado_profesional" && "Cancelaste vos"}
                      {m.eventType === "reprogramado_cliente" && "El cliente cambió el horario"}
                      {m.eventType === "reprogramado_profesional" && "Modificaste el horario"}
                    </div>
                    {isCancelled ? (
                      <div style={styles.historyNotes}>
                        {m.originalDateKey ? formatDateLong(m.originalDateKey) : "?"} · {m.originalStart} hs
                        {m.serviceName ? ` · ${m.serviceName}` : ""}
                      </div>
                    ) : (
                      <div style={styles.historyNotes}>
                        De {m.originalDateKey ? formatDateLong(m.originalDateKey) : "?"} {m.originalStart} hs
                        {" → "}
                        {m.newDateKey ? formatDateLong(m.newDateKey) : "?"} {m.newStart} hs
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button style={{ ...styles.deleteBtn, marginTop: 20 }} onClick={() => deleteClient(selected.id)}>
          <Trash2 size={16} /> Eliminar cliente
        </button>
      </div>
    );
  }

  if (showFaltas) {
    const rows = cancellationsAndNoShows(allHistory || [], appointments);
    const samePhone = (a, b) => !!a && !!b && formatPhoneForWhatsapp(a) === formatPhoneForWhatsapp(b);
    const findClient = (r) => clients.find(c => (r.clientId && c.id === r.clientId) || samePhone(c.phone, r.clientPhone));
    const dates = (list) => list.map(x => `${x.dateKey ? formatDateShort(x.dateKey) : "?"} ${x.start || ""}`.trim()).join(", ");
    return (
      <div style={styles.viewWrap}>
        <button style={styles.backBtn} onClick={() => setShowFaltas(false)}>
          <ChevronLeft size={16} /> Clientes
        </button>
        <h2 style={styles.sectionTitle}>Cancelaciones y faltas</h2>
        {allHistory === null ? (
          <p style={styles.emptyMsg}>Cargando…</p>
        ) : rows.length === 0 ? (
          <p style={styles.emptyMsg}>Nadie canceló ni faltó todavía.</p>
        ) : (
          <div style={styles.clientList}>
            {rows.map(r => {
              const client = findClient(r);
              return (
                <button key={r.key} style={{ ...styles.clientRow, cursor: client ? "pointer" : "default" }} onClick={() => { if (client) { setShowFaltas(false); setSelected(client); } }}>
                  <div style={{ flex: 1, textAlign: "left" }}>
                    <span style={styles.clientRowName}>{client?.name || r.clientName || "Sin nombre"}</span>
                    <div style={styles.clientRowMeta}>
                      {r.cancellations.length} cancelaci{r.cancellations.length === 1 ? "ón" : "ones"} · {r.noShows.length} falta{r.noShows.length === 1 ? "" : "s"}
                    </div>
                    {r.cancellations.length > 0 && <div style={{ ...styles.clientRowMeta, color: "#A6483A" }}>Canceló: {dates(r.cancellations)}</div>}
                    {r.noShows.length > 0 && <div style={{ ...styles.clientRowMeta, color: "#8A6A20" }}>No vino: {dates(r.noShows)}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={styles.viewWrap}>
      <h2 style={styles.sectionTitle}>Clientes ({clients.length})</h2>
      <button style={{ ...styles.addServiceBtn, marginBottom: 10 }} onClick={openFaltas}>
        Cancelaciones y faltas
      </button>
      <input
        style={styles.input}
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Buscar cliente…"
      />

      {!showAddForm ? (
        <button style={styles.addServiceBtn} onClick={() => setShowAddForm(true)}>
          <UserPlus size={16} /> Nuevo cliente
        </button>
      ) : (
        <form style={styles.newServiceForm} onSubmit={addClient}>
          {canImportContact && (
            <button type="button" style={{ ...styles.addServiceBtn, marginBottom: 10 }} onClick={importContact}>
              <UserPlus size={16} /> Importar contacto
            </button>
          )}
          <label style={styles.fieldLabel}>Nombre</label>
          <input style={styles.input} value={newName} onChange={e => setNewName(e.target.value)} placeholder="Nombre y apellido" autoFocus
            enterKeyHint="next"
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form.elements.newPhone.focus(); } }} />
          <label style={styles.fieldLabel}>Teléfono</label>
          <input style={styles.input} name="newPhone" type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="Ej: 11 2345 6789" enterKeyHint="done" />
          <div style={styles.modalActions}>
            <button type="button" style={styles.cancelBtn} onClick={() => { setShowAddForm(false); setNewName(""); setNewPhone(""); }}>Cancelar</button>
            <button type="submit" disabled={savingClient} style={{ ...styles.saveBtn, opacity: savingClient ? 0.6 : 1 }}><Check size={16} /> {savingClient ? "Guardando…" : "Guardar"}</button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <p style={styles.emptyMsg}>{clients.length === 0 ? "Todavía no tenés clientes cargados. Aparecerán acá al crear turnos." : "Sin resultados."}</p>
      ) : (
        <div style={styles.clientList}>
          {filtered.map(c => {
            const stats = clientStats(c, appointments, services);
            return (
              <button key={c.id} style={styles.clientRow} onClick={() => setSelected(c)}>
                <div style={styles.clientAvatarSm}><User size={16} color="#EFE9DF" /></div>
                <div style={{ flex: 1, textAlign: "left" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={styles.clientRowName}>{c.name}</span>
                    {stats.isNew && <span style={styles.newBadgeSm}>Nuevo</span>}
                  </div>
                  <div style={styles.clientRowMeta}>{stats.sessions} sesión{stats.sessions !== 1 ? "es" : ""}{c.phone ? ` · ${c.phone}` : ""}</div>
                </div>
                <FileText size={14} color="#8A8275" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ====================================================================
// VISTA RÁPIDA DE CLIENTE (desde el modal de turno)
// ====================================================================
export function ClientQuickViewModal({ client, appointments, services, onClose }) {
  const history = clientHistory(client, appointments);
  const stats = clientStats(client, appointments, services);
  const waLink = formatPhoneForWhatsapp(client.phone) ? `https://wa.me/${formatPhoneForWhatsapp(client.phone)}` : null;

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h3 style={styles.modalTitle}>Ficha del cliente</h3>
          <button type="button" style={styles.iconBtn} onClick={onClose}><X size={18} /></button>
        </div>

        <div style={styles.clientDetailHeader}>
          <div style={styles.clientAvatar}><User size={20} color="#EFE9DF" /></div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={styles.clientDetailName}>{client.name}</h2>
              {stats.isNew && <span style={styles.newBadge}><Star size={10} /> Nuevo</span>}
            </div>
            {client.phone && <p style={styles.clientDetailPhone}>{client.phone}</p>}
          </div>
          {waLink && (
            <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.waIconBtn}>
              <MessageCircle size={17} />
            </a>
          )}
        </div>

        <div style={styles.clientStatsGrid}>
          <div style={styles.clientStatBox}>
            <div style={styles.clientStatValue}>{stats.completed}</div>
            <div style={styles.clientStatLabel}>Sesiones</div>
          </div>
          <div style={styles.clientStatBox}>
            <div style={styles.clientStatValue}>{formatPrice(stats.totalSpent)}</div>
            <div style={styles.clientStatLabel}>Total gastado</div>
          </div>
          <div style={styles.clientStatBox}>
            <div style={{ ...styles.clientStatValue, color: stats.ausencias > 0 ? "#A6483A" : "#2A2622" }}>{stats.ausencias}</div>
            <div style={styles.clientStatLabel}>Inasistencias</div>
          </div>
        </div>

        {client.notes && (
          <>
            <label style={styles.fieldLabel}>Notas clínicas</label>
            <p style={{ ...styles.emptyMsg, color: "#2A2622", whiteSpace: "pre-wrap" }}>{client.notes}</p>
          </>
        )}

        <label style={styles.fieldLabel}>Historial de sesiones ({history.length})</label>
        {history.length === 0 ? (
          <p style={styles.emptyMsg}>Sin sesiones registradas todavía.</p>
        ) : (
          <div style={styles.historyList}>
            {history.map(h => {
              const svc = services.find(s => s.id === h.serviceId);
              return (
                <div key={h.id} style={styles.historyItem}>
                  <div style={{ width: 4, borderRadius: 2, background: svc?.color || "#B5654A", alignSelf: "stretch" }} />
                  <div style={{ flex: 1 }}>
                    <div style={styles.historyDate}>
                      {new Date(h.dateKey + "T00:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
                      {" · "}{h.start}–{h.end}
                    </div>
                    <div style={styles.historyService}>{svc?.name}{svc?.price ? ` · ${formatPrice(getAppointmentPrice(h, svc))}` : ""}</div>
                  </div>
                  <span style={{ ...styles.historyStatusTag, color: STATUS[h.status]?.color }}>{STATUS[h.status]?.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ====================================================================
// SERVICIOS VIEW
// ====================================================================
// En qué lugares se ofrece el servicio (ninguno marcado = todos) y precio distinto por lugar.
function ServiceLocationFields({ locations, locationIds, setLocationIds, priceByLocation, setPriceByLocation, basePrice }) {
  if (locations.length < 2) return null;
  const allSelected = locationIds.length === 0;
  function toggle(id) {
    const current = allSelected ? locations.map(l => l.id) : locationIds;
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
    if (next.length === 0) return;
    setLocationIds(next.length === locations.length ? [] : next);
  }
  return (
    <>
      <label style={styles.fieldLabel}>Lugares donde se ofrece</label>
      {locations.map(loc => {
        const offered = allSelected || locationIds.includes(loc.id);
        return (
          <div key={loc.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, fontSize: 13, color: "#2A2622", cursor: "pointer" }}>
              <input type="checkbox" checked={offered} onChange={() => toggle(loc.id)} />
              {loc.name}
            </label>
            {offered && (
              <input
                type="number" min={0} step={500}
                style={{ ...styles.input, width: 120, margin: 0 }}
                value={priceByLocation[loc.id] || ""}
                onChange={e => setPriceByLocation({ ...priceByLocation, [loc.id]: Number(e.target.value) || 0 })}
                placeholder={`$ ${Number(basePrice) || 0}`}
              />
            )}
          </div>
        );
      })}
      <p style={{ fontSize: 11.5, color: "#8A8275", margin: "0 0 10px" }}>Dejá el precio vacío para usar el precio base.</p>
    </>
  );
}

function PaymentLinkField({ label, value, onChange }) {
  const invalid = value.trim() && !isHttpsUrl(value.trim());
  return (
    <>
      <label style={styles.fieldLabel}>{label}</label>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input style={{ ...styles.input, flex: 1, minWidth: 0 }} inputMode="url" value={value} onChange={e => onChange(e.target.value)} placeholder="Opcional · https://..." />
        {value && (
          <button type="button" style={styles.iconBtnGhost} title={`Quitar ${label}`} onClick={() => onChange("")}>
            <X size={15} />
          </button>
        )}
      </div>
      {invalid && <p style={{ fontSize: 12, color: "#A6483A", margin: "4px 0 0" }}>El link tiene que empezar con https://</p>}
    </>
  );
}

// Solo se guardan precios por lugar de lugares donde se ofrece el servicio.
function cleanPriceByLocation(priceByLocation, locationIds) {
  return Object.fromEntries(Object.entries(priceByLocation)
    .filter(([id, p]) => p > 0 && (locationIds.length === 0 || locationIds.includes(id))));
}

export function ServiciosView({ services, onAddService, onUpdateService, onDeleteService, businessInfo, onSaveBusinessInfo, locations = [] }) {
  const [showForm, setShowForm] = useState(false);
  const [editingService, setEditingService] = useState(null); // { id, name, duration, price, color }
  const [showMsgs, setShowMsgs] = useState(false);
  const [msgRecordatorio, setMsgRecordatorio] = useState("");
  const [msgConfirmacion, setMsgConfirmacion] = useState("");
  const [msgSena, setMsgSena] = useState("");
  const [msgPagoGiftCard, setMsgPagoGiftCard] = useState("");
  const [msgSaved, setMsgSaved] = useState(false);

  useEffect(() => {
    if (businessInfo) {
      setMsgRecordatorio(businessInfo.msgRecordatorio || "");
      setMsgConfirmacion(businessInfo.msgConfirmacion || "");
      setMsgSena(businessInfo.msgSena || DEFAULT_BUSINESS_INFO.msgSena);
      setMsgPagoGiftCard(businessInfo.msgPagoGiftCard || DEFAULT_BUSINESS_INFO.msgPagoGiftCard);
    }
  }, [businessInfo?.msgRecordatorio, businessInfo?.msgConfirmacion, businessInfo?.msgSena, businessInfo?.msgPagoGiftCard]);

  function saveMsgs(e) {
    e.preventDefault();
    onSaveBusinessInfo({ msgRecordatorio, msgConfirmacion, msgSena, msgPagoGiftCard });
    setMsgSaved(true);
    setTimeout(() => setMsgSaved(false), 2000);
  }
  const [name, setName] = useState("");
  const [duration, setDuration] = useState(60);
  const [restMinutes, setRestMinutes] = useState(0);
  const [price, setPrice] = useState(20000);
  const [price2, setPrice2] = useState(0);
  const [price3, setPrice3] = useState(0);
  const [color, setColor] = useState("#B5654A");
  const [category, setCategory] = useState("");
  const existingCategories = [...new Set(services.map(s => (s.category || "").trim()).filter(Boolean))];
  const categoryField = (
    <>
      <label style={styles.fieldLabel}>Título (opcional)</label>
      <input style={styles.input} value={category} onChange={e => setCategory(e.target.value)} placeholder="Ej: Masajes, Faciales, Depilación" list="service-categories" />
      <datalist id="service-categories">
        {existingCategories.map(c => <option key={c} value={c} />)}
      </datalist>
      <p style={{ fontSize: 11.5, color: "#8A8275", margin: "4px 0 10px" }}>Los servicios con el mismo título se muestran juntos en reservas.</p>
    </>
  );
  const [locationIds, setLocationIds] = useState([]);
  const [priceByLocation, setPriceByLocation] = useState({});
  const locationFields = (
    <ServiceLocationFields
      locations={locations}
      locationIds={locationIds} setLocationIds={setLocationIds}
      priceByLocation={priceByLocation} setPriceByLocation={setPriceByLocation}
      basePrice={price}
    />
  );
  const locationData = () => ({ locationIds, priceByLocation: cleanPriceByLocation(priceByLocation, locationIds) });
  const [paymentLink, setPaymentLink] = useState("");
  const [paymentLink2, setPaymentLink2] = useState("");
  const [paymentLink3, setPaymentLink3] = useState("");
  // Un combo sin precio no se vende: su link no se muestra ni se guarda.
  const paymentData = () => ({
    paymentLink: paymentLink.trim(),
    paymentLink2: Number(price2) > 0 ? paymentLink2.trim() : "",
    paymentLink3: Number(price3) > 0 ? paymentLink3.trim() : "",
  });
  const paymentLinksValid = () => Object.values(paymentData()).every(l => !l || isHttpsUrl(l));
  const paymentFields = (
    <>
      <PaymentLinkField label="Link de pago" value={paymentLink} onChange={setPaymentLink} />
      {Number(price2) > 0 && <PaymentLinkField label="Link de pago combo x2" value={paymentLink2} onChange={setPaymentLink2} />}
      {Number(price3) > 0 && <PaymentLinkField label="Link de pago combo x3" value={paymentLink3} onChange={setPaymentLink3} />}
      <p style={{ fontSize: 11.5, color: "#8A8275", margin: "6px 0 10px" }}>
        Si cambiás un precio, actualizá su link. Para borrar un link, quitalo y guardá. El botón de pago no aparece cuando el precio final es distinto, por ejemplo con descuento o precio por lugar.
      </p>
    </>
  );

  const palette = ["#B5654A", "#6E7F5C", "#8B4226", "#4A5A6B", "#7A5C3E", "#5C4A6B"];

  function resetForm() {
    setName(""); setDuration(60); setRestMinutes(0); setPrice(20000); setPrice2(0); setPrice3(0); setColor("#B5654A"); setCategory("");
    setLocationIds([]); setPriceByLocation({});
    setPaymentLink(""); setPaymentLink2(""); setPaymentLink3("");
  }

  function addService(e) {
    e.preventDefault();
    if (!name.trim() || !paymentLinksValid()) return;
    onAddService({ name: name.trim(), duration: Number(duration), restMinutes: Math.max(0, Number(restMinutes) || 0), color, price: Number(price) || 0, price2: Number(price2) || 0, price3: Number(price3) || 0, category: category.trim(), ...locationData(), ...paymentData() });
    resetForm();
    setShowForm(false);
  }

  function startEdit(s) {
    setEditingService(s);
    setName(s.name); setDuration(s.duration); setRestMinutes(s.restMinutes || 0); setPrice(s.price || 0); setPrice2(s.price2 || 0); setPrice3(s.price3 || 0); setColor(s.color); setCategory(s.category || "");
    setLocationIds(s.locationIds || []); setPriceByLocation(s.priceByLocation || {});
    setPaymentLink(s.paymentLink || ""); setPaymentLink2(s.paymentLink2 || ""); setPaymentLink3(s.paymentLink3 || "");
    setShowForm(false);
  }

  function saveEdit(e) {
    e.preventDefault();
    if (!name.trim() || !paymentLinksValid()) return;
    onUpdateService(editingService.id, { name: name.trim(), duration: Number(duration), restMinutes: Math.max(0, Number(restMinutes) || 0), color, price: Number(price) || 0, price2: Number(price2) || 0, price3: Number(price3) || 0, category: category.trim(), ...locationData(), ...paymentData() });
    setEditingService(null);
    resetForm();
  }

  return (
    <div style={styles.viewWrap}>
      <h2 style={styles.sectionTitle}>Servicios</h2>
      <div style={styles.serviceList}>
        {groupServicesByCategory(services).map(group => (
          <React.Fragment key={group.title || "_"}>
          {group.title && <div style={{ fontSize: 12, fontWeight: 700, color: "#8A7E70", textTransform: "uppercase", letterSpacing: "0.05em", margin: "8px 0 2px" }}>{group.title}</div>}
        {group.services.map(s => (
          <div key={s.id}>
            <div style={styles.serviceRow}>
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: s.color, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={styles.serviceRowName}>{s.name}</div>
                <div style={styles.serviceRowMeta}>{s.duration} minutos{s.restMinutes ? ` + ${s.restMinutes} de descanso` : ""}{s.price ? ` · ${formatPrice(s.price)}` : ""}</div>
                {locations.length > 1 && (
                  <div style={{ ...styles.serviceRowMeta, fontSize: 11, color: "#8A7E70", marginTop: 2 }}>
                    {locations.filter(l => !s.locationIds?.length || s.locationIds.includes(l.id))
                      .map(l => s.priceByLocation?.[l.id] > 0 ? `${l.name} ${formatPrice(s.priceByLocation[l.id])}` : l.name)
                      .join(" · ")}
                  </div>
                )}
                {(s.price2 > 0 || s.price3 > 0) && (
                  <div style={{ ...styles.serviceRowMeta, fontSize: 11, color: "#8A7E70", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    Combos:
                    {[["price2", "x2"], ["price3", "x3"]].filter(([k]) => s[k] > 0).map(([k, label]) => (
                      <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#E8E2D8", borderRadius: 6, padding: "2px 4px 2px 7px" }}>
                        {label} {formatPrice(s[k])}
                        <button
                          type="button"
                          title={`Quitar combo ${label}`}
                          style={{ background: "none", border: "none", cursor: "pointer", padding: 2, display: "flex", color: "#A6483A" }}
                          onClick={() => {
                            if (!window.confirm(`¿Quitar el combo ${label} de ${s.name}? Ya no se va a poder comprar desde reservas.`)) return;
                            onUpdateService(s.id, { [k]: 0, [k === "price2" ? "paymentLink2" : "paymentLink3"]: "" });
                            if (editingService?.id === s.id) {
                              (k === "price2" ? setPrice2 : setPrice3)(0);
                              (k === "price2" ? setPaymentLink2 : setPaymentLink3)("");
                            }
                          }}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {(s.paymentLink || s.paymentLink2 || s.paymentLink3) && (
                  <div style={{ ...styles.serviceRowMeta, fontSize: 11, color: "#8A7E70", marginTop: 4 }}>Con link de pago</div>
                )}
              </div>
              <button style={styles.iconBtnGhost} onClick={() => editingService?.id === s.id ? setEditingService(null) : startEdit(s)}>
                <Pencil size={15} />
              </button>
              <button style={styles.iconBtnGhost} onClick={() => onDeleteService(s.id)}>
                <Trash2 size={15} />
              </button>
            </div>
            {editingService?.id === s.id && (
              <form style={{ ...styles.newServiceForm, marginTop: 4 }} onSubmit={saveEdit}>
                <label style={styles.fieldLabel}>Nombre</label>
                <input style={styles.input} value={name} onChange={e => setName(e.target.value)} autoFocus />
                {categoryField}
                <div style={styles.fieldRow}>
                  <div style={{ flex: 1 }}>
                    <label style={styles.fieldLabel}>Duración (min)</label>
                    <input type="number" style={styles.input} value={duration} onChange={e => setDuration(e.target.value)} min={10} step={5} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={styles.fieldLabel}>Precio ($)</label>
                    <input type="number" style={styles.input} value={price} onChange={e => setPrice(e.target.value)} min={0} step={500} />
                  </div>
                </div>
                <label style={styles.fieldLabel}>Descanso después (min)</label>
                <input type="number" style={styles.input} value={restMinutes} onChange={e => setRestMinutes(e.target.value)} min={0} step={5} />
                <p style={{ fontSize: 11.5, color: "#8A8275", margin: "4px 0 10px" }}>Tiempo libre que queda después de cada turno de este servicio, antes del siguiente. Con 0, los turnos van uno detrás del otro.</p>
                <div style={styles.fieldRow}>
                  <div style={{ flex: 1 }}>
                    <label style={styles.fieldLabel}>Combo x2 ($)</label>
                    <input type="number" style={styles.input} value={price2} onChange={e => setPrice2(e.target.value)} min={0} step={500} placeholder="Opcional" />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={styles.fieldLabel}>Combo x3 ($)</label>
                    <input type="number" style={styles.input} value={price3} onChange={e => setPrice3(e.target.value)} min={0} step={500} placeholder="Opcional" />
                  </div>
                </div>
                {locationFields}{paymentFields}
                <label style={styles.fieldLabel}>Color</label>
                <div style={styles.colorRow}>
                  {palette.map(c => (
                    <button type="button" key={c} onClick={() => setColor(c)}
                      style={{ ...styles.colorDot, background: c, ...(color === c ? styles.colorDotActive : {}) }} />
                  ))}
                </div>
                <div style={styles.modalActions}>
                  <button type="button" style={styles.cancelBtn} onClick={() => setEditingService(null)}>Cancelar</button>
                  <button type="submit" style={styles.saveBtn}><Check size={16} /> Guardar</button>
                </div>
              </form>
            )}
          </div>
        ))}
          </React.Fragment>
        ))}
      </div>

      {!showForm ? (
        <button style={styles.addServiceBtn} onClick={() => setShowForm(true)}>
          <Plus size={16} /> Agregar servicio
        </button>
      ) : (
        <form style={styles.newServiceForm} onSubmit={addService}>
          <label style={styles.fieldLabel}>Nombre</label>
          <input style={styles.input} value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Drenaje linfático" autoFocus />
          {categoryField}
          <div style={styles.fieldRow}>
            <div style={{ flex: 1 }}>
              <label style={styles.fieldLabel}>Duración (min)</label>
              <input type="number" style={styles.input} value={duration} onChange={e => setDuration(e.target.value)} min={10} step={5} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={styles.fieldLabel}>Precio ($)</label>
              <input type="number" style={styles.input} value={price} onChange={e => setPrice(e.target.value)} min={0} step={500} />
            </div>
          </div>
          <label style={styles.fieldLabel}>Descanso después (min)</label>
          <input type="number" style={styles.input} value={restMinutes} onChange={e => setRestMinutes(e.target.value)} min={0} step={5} />
          <p style={{ fontSize: 11.5, color: "#8A8275", margin: "4px 0 10px" }}>Tiempo libre que queda después de cada turno de este servicio, antes del siguiente. Con 0, los turnos van uno detrás del otro.</p>
          <div style={styles.fieldRow}>
            <div style={{ flex: 1 }}>
              <label style={styles.fieldLabel}>Combo x2 ($)</label>
              <input type="number" style={styles.input} value={price2} onChange={e => setPrice2(e.target.value)} min={0} step={500} placeholder="Opcional" />
            </div>
            <div style={{ flex: 1 }}>
              <label style={styles.fieldLabel}>Combo x3 ($)</label>
              <input type="number" style={styles.input} value={price3} onChange={e => setPrice3(e.target.value)} min={0} step={500} placeholder="Opcional" />
            </div>
          </div>
          {locationFields}{paymentFields}
          <label style={styles.fieldLabel}>Color</label>
          <div style={styles.colorRow}>
            {palette.map(c => (
              <button
                type="button"
                key={c}
                onClick={() => setColor(c)}
                style={{ ...styles.colorDot, background: c, ...(color === c ? styles.colorDotActive : {}) }}
              />
            ))}
          </div>
          <div style={styles.modalActions}>
            <button type="button" style={styles.cancelBtn} onClick={() => setShowForm(false)}>Cancelar</button>
            <button type="submit" style={styles.saveBtn}><Check size={16} /> Guardar</button>
          </div>
        </form>
      )}

      <div style={{ marginTop: 24, borderTop: "1px solid #D8D0C4", paddingTop: 16 }}>
        <button
          type="button"
          style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", padding: 0, color: "#2A2622", fontSize: 14, fontWeight: 600 }}
          onClick={() => setShowMsgs(v => !v)}
        >
          <MessageCircle size={15} />
          Mensajes de WhatsApp
          {showMsgs ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {showMsgs && (
          <form style={{ marginTop: 12 }} onSubmit={saveMsgs}>
            <p style={{ fontSize: 12, color: "#8A7E70", marginBottom: 12, lineHeight: 1.5 }}>
              Variables disponibles: <code>{"{nombre}"}</code>, <code>{"{servicio}"}</code>, <code>{"{hora}"}</code>, <code>{"{direccion}"}</code>, <code>{"{cuando}"}</code> (recordatorio), <code>{"{fecha}"}</code> (confirmación)
            </p>

            <label style={styles.fieldLabel}>Recordatorio (hoy / mañana)</label>
            <textarea
              style={{ ...styles.input, height: 72, resize: "vertical", fontFamily: "inherit", fontSize: 13 }}
              value={msgRecordatorio}
              onChange={e => setMsgRecordatorio(e.target.value)}
            />

            <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Confirmación de turno</label>
            <textarea
              style={{ ...styles.input, height: 72, resize: "vertical", fontFamily: "inherit", fontSize: 13 }}
              value={msgConfirmacion}
              onChange={e => setMsgConfirmacion(e.target.value)}
            />

            <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Pedido de seña</label>
            <textarea
              style={{ ...styles.input, height: 72, resize: "vertical", fontFamily: "inherit", fontSize: 13 }}
              value={msgSena}
              onChange={e => setMsgSena(e.target.value)}
            />

            <label style={{ ...styles.fieldLabel, marginTop: 10 }}>Pedido de pago de gift card</label>
            <p style={{ fontSize: 12, color: "#8A7E70", margin: "0 0 6px", lineHeight: 1.5 }}>
              Variables: <code>{"{nombre}"}</code> (quien compra), <code>{"{para}"}</code> (quien la recibe), <code>{"{servicio}"}</code>, <code>{"{monto}"}</code>, <code>{"{datos_pago}"}</code> (tu alias y link de pago)
            </p>
            <textarea
              style={{ ...styles.input, height: 120, resize: "vertical", fontFamily: "inherit", fontSize: 13 }}
              value={msgPagoGiftCard}
              onChange={e => setMsgPagoGiftCard(e.target.value)}
            />

            <div style={styles.modalActions}>
              <button type="submit" style={styles.saveBtn}>
                {msgSaved ? <><Check size={16} /> Guardado</> : <><Check size={16} /> Guardar mensajes</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ====================================================================
// COMBOS VIEW
// ====================================================================
export function CombosView({ combos, services = [], businessInfo }) {
  const now = Date.now();
  const [confirming, setConfirming] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const pending = combos
    .filter(c => c.status === "pending")
    .sort((a, b) => b.createdAt - a.createdAt);
  const active = combos
    .filter(c => c.status === "active")
    .sort((a, b) => a.expiresAt - b.expiresAt);

  async function handleActivate(id) {
    setConfirming(id);
    try {
      await activateCombo(id);
    } catch (e) {
      window.alert(e.message || "No se pudo confirmar el pago.");
    } finally {
      setConfirming(null);
    }
  }

  async function handleReject(id) {
    if (!window.confirm("¿Rechazar este pedido de combo?")) return;
    setConfirming(id);
    try {
      await deleteCombo(id);
    } catch (e) {
      window.alert(e.message || "No se pudo rechazar el pedido.");
    } finally {
      setConfirming(null);
    }
  }

  async function handleDelete(c) {
    const msg = c.status === "active" && c.activatedAt
      ? "¿Cancelar y eliminar este combo? Si el pago ya estaba confirmado este mes, se descuenta de lo cobrado."
      : "¿Eliminar este combo?";
    if (!window.confirm(msg)) return;
    setConfirming(c.id);
    try {
      await deleteCombo(c.id);
    } catch (e) {
      window.alert(e.message || "No se pudo eliminar el combo.");
    } finally {
      setConfirming(null);
    }
  }

  function waLinkFor(c) {
    const waPhone = formatPhoneForWhatsapp(c.clientPhone);
    if (!waPhone) return null;
    const expired = c.expiresAt < now;
    const fecha = formatDateLong(new Date(c.expiresAt).toISOString().slice(0, 10));
    const msg = expired
      ? `Hola ${c.clientName}! Tu combo de ${c.serviceName} venció y te quedan ${c.sessionsRemaining} sesión${c.sessionsRemaining !== 1 ? "es" : ""} sin usar. ¿Coordinamos un turno?`
      : `Hola ${c.clientName}! Te quedan ${c.sessionsRemaining} sesión${c.sessionsRemaining !== 1 ? "es" : ""} de tu combo de ${c.serviceName} que vence el ${fecha}. ¿Coordinamos un turno?`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <div style={styles.viewWrap}>
      {pending.length > 0 && (
        <>
          <h2 style={styles.sectionTitle}>Pendientes de pago ({pending.length})</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
            {pending.map(c => (
              <div key={c.id} style={{ background: "#FFF8EC", border: "1.5px solid #C9973A", borderRadius: 10, padding: "12px 14px" }}>
                {editingId === c.id ? (
                  <ComboEditForm combo={c} services={services} onClose={() => setEditingId(null)} />
                ) : (
                  <>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: "#2A2622" }}>
                      {c.clientName}{c.fromName ? ` 🎁 (regalo de ${c.fromName})` : ""}
                    </div>
                    <div style={{ fontSize: 12, color: "#6A6055", marginBottom: 8 }}>
                      {c.serviceName} · x{c.totalSessions} · {formatPrice(c.pricePaid)} · {c.clientPhone}
                      {c.fromName && c.buyerPhone ? ` · pagó ${c.buyerPhone}` : ""}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        style={{ ...styles.saveBtn, padding: "6px 12px", fontSize: 12 }}
                        onClick={() => handleActivate(c.id)}
                        disabled={confirming === c.id}
                      >
                        <Check size={13} /> Confirmar pago
                      </button>
                      <button
                        type="button"
                        style={{ ...styles.iconBtnGhost, padding: "6px 8px" }}
                        onClick={() => setEditingId(c.id)}
                        title="Editar combo"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        style={{ ...styles.cancelBtn, padding: "6px 12px", fontSize: 12 }}
                        onClick={() => handleReject(c.id)}
                        disabled={confirming === c.id}
                      >
                        Rechazar
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 style={styles.sectionTitle}>Combos activos ({active.length})</h2>
      {active.length === 0 ? (
        <p style={styles.emptyMsg}>No hay combos activos.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {active.map(c => {
            const expired = c.expiresAt < now;
            const daysLeft = Math.ceil((c.expiresAt - now) / (24 * 60 * 60 * 1000));
            const nearExpiry = expired || daysLeft <= 7;
            const waLink = waLinkFor(c);
            if (editingId === c.id) {
              return (
                <div key={c.id} style={{ background: "#E8E2D8", borderRadius: 10, padding: "12px 14px" }}>
                  <ComboEditForm combo={c} services={services} onClose={() => setEditingId(null)} />
                </div>
              );
            }
            return (
              <div key={c.id} style={{ background: "#E8E2D8", borderRadius: 10, padding: "12px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: "#2A2622" }}>
                    {c.clientName}{c.fromName ? " 🎁" : ""}
                  </div>
                  <div style={{ fontSize: 12, color: "#6A6055" }}>
                    {c.serviceName} · {c.sessionsRemaining}/{c.totalSessions} sesiones · {formatPrice(c.pricePaid)}
                  </div>
                  <div style={{ fontSize: 11, color: nearExpiry ? "#A6483A" : "#8A7E70", fontWeight: nearExpiry ? 700 : 400, marginTop: 2 }}>
                    {expired ? "Vencido" : `Vence en ${daysLeft} día${daysLeft !== 1 ? "s" : ""}`}
                  </div>
                </div>
                {waLink && (
                  <a href={waLink} target="_blank" rel="noopener noreferrer" style={styles.waIconBtn} title="Avisar por WhatsApp">
                    <MessageCircle size={17} />
                  </a>
                )}
                <button
                  type="button"
                  style={styles.iconBtnGhost}
                  onClick={() => setEditingId(c.id)}
                  title="Editar combo"
                >
                  <Pencil size={15} />
                </button>
                <button
                  style={styles.iconBtnGhost}
                  onClick={() => handleDelete(c)}
                  disabled={confirming === c.id}
                  title="Cancelar / eliminar combo"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ComboEditForm({ combo, services, onClose }) {
  const [serviceId, setServiceId] = useState(combo.serviceId);
  const [totalSessions, setTotalSessions] = useState(combo.totalSessions);
  const [pricePaid, setPricePaid] = useState(combo.pricePaid);
  const [saving, setSaving] = useState(false);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const svc = services.find(s => s.id === serviceId);
      const used = combo.totalSessions - combo.sessionsRemaining;
      const newTotal = Number(totalSessions) || combo.totalSessions;
      await updateCombo(combo.id, {
        serviceId,
        serviceName: svc?.name || combo.serviceName,
        totalSessions: newTotal,
        sessionsRemaining: Math.max(0, newTotal - used),
        pricePaid: Number(pricePaid) || 0,
      });
      onClose();
    } catch (e) {
      window.alert(e.message || "No se pudo modificar el combo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave}>
      <label style={styles.fieldLabel}>Servicio</label>
      <select style={styles.input} value={serviceId} onChange={e => setServiceId(e.target.value)}>
        {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <div style={styles.fieldRow}>
        <div style={{ flex: 1 }}>
          <label style={styles.fieldLabel}>Sesiones totales</label>
          <input type="number" style={styles.input} min={1} value={totalSessions} onChange={e => setTotalSessions(e.target.value)} />
        </div>
        <div style={{ flex: 1 }}>
          <label style={styles.fieldLabel}>Precio pagado ($)</label>
          <input type="number" style={styles.input} min={0} step={500} value={pricePaid} onChange={e => setPricePaid(e.target.value)} />
        </div>
      </div>
      <div style={styles.modalActions}>
        <button type="button" style={styles.cancelBtn} onClick={onClose}>Cancelar</button>
        <button type="submit" style={styles.saveBtn} disabled={saving}><Check size={16} /> Guardar</button>
      </div>
    </form>
  );
}
