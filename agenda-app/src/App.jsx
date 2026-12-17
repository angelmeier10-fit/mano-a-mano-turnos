import React, { useState, useEffect } from "react";
import { auth, watchAuthState, logout } from "./auth";
import LoginScreen from "./LoginScreen";
import Header from "./Header";
import { AgendaView } from "./AgendaComponents";
import { ClientesView, ServiciosView, CombosView } from "./ClientesServiciosViews";
import NegocioView from "./NegocioView";
import GiftCardsView from "./GiftCardsView";
import { NoBusinessScreen, StartGuide } from "./AltaViews";
import { AdminView, SubscriptionBanner, SubscriptionSection } from "./SuscripcionViews";
import {
  DEFAULT_BUSINESS_ID, setBusinessId, getBusinessForOwner,
  listenServices, addService, updateService, deleteService,
  listenAvailability, addAvailabilitySlot, removeAvailabilitySlot, addAvailabilitySlotsBatch, removeAvailabilitySlotsByIds,
  listenAppointments, listenIncomingPendingAppointments, createAppointment, updateAppointment, deleteAppointment,
  listenClients, upsertClientByName, updateClient, deleteClient,
  listenBusinessInfo, setBusinessInfo,
  listenGiftCards, listenCombos,
  listenIncomingPendingGiftCards, listenIncomingPendingCombos, listenIncomingClientHistory,
  listenLocations, addLocation, updateLocation, deleteLocation,
} from "../../shared/firestoreApi";
import { DEFAULT_BUSINESS_INFO, GoogleFontsHref, sortLocations, subscriptionStatus, parseSharedContact, isGiftCardAppt, historyEventNotice } from "../../shared/helpers";
import styles from "../../shared/styles";

function GoogleFontsLoader() {
  useEffect(() => {
    const link = document.createElement("link");
    link.href = GoogleFontsHref();
    link.rel = "stylesheet";
    document.head.appendChild(link);
    return () => document.head.removeChild(link);
  }, []);
  return null;
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  // undefined = buscando, null = la cuenta no tiene negocio, string = id del negocio
  const [bizId, setBizId] = useState(undefined);
  // Un error de red no significa que la cuenta no tenga negocio: no debe mostrar el alta.
  const [bizLookupFailed, setBizLookupFailed] = useState(false);

  const [view, setView] = useState("agenda");
  const [services, setServices] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [clients, setClients] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [businessInfo, setBusinessInfoState] = useState(DEFAULT_BUSINESS_INFO);
  // Aparte de businessInfo para no mostrar el nombre por defecto mientras carga el negocio real.
  const [businessName, setBusinessName] = useState("");
  const [giftCards, setGiftCards] = useState([]);
  const [combos, setCombos] = useState([]);
  const [locations, setLocations] = useState([]);
  const [apptNotifs, setApptNotifs] = useState([]); // [{ id, clientName, dateKey, start }]
  const [purchaseNotifs, setPurchaseNotifs] = useState([]); // [{ id, kind: "giftcard"|"combo", label }]
  const [historyNotifs, setHistoryNotifs] = useState([]); // [{ id, cancelled, text }]
  const [openApptId, setOpenApptId] = useState(null);
  const [sharedContact, setSharedContact] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const contact = parseSharedContact(params.get("title"), params.get("text"));
    if (params.has("text") || params.has("title")) window.history.replaceState(null, "", window.location.pathname);
    return contact;
  });

  useEffect(() => {
    const unsub = watchAuthState((u) => {
      setUser(u);
      setAuthChecked(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) { setBizId(undefined); return; }
    let cancelled = false;
    getBusinessForOwner(user.uid)
      .then(id => {
        if (cancelled) return;
        if (id) setBusinessId(id);
        setBizId(id);
      })
      .catch(err => {
        console.error("[agenda] No se pudo buscar el negocio de la cuenta:", err);
        if (!cancelled) setBizLookupFailed(true);
      });
    return () => { cancelled = true; };
  }, [user]);

  // Recargar al salir evita que otra cuenta en el mismo dispositivo vea datos en memoria.
  async function handleLogout() {
    await logout();
    window.location.reload();
  }

  // El permiso de notificaciones solo se puede pedir con un gesto del usuario
  // (los navegadores ignoran/bloquean el pedido si se dispara solo al cargar la página).
  const [notifPermission, setNotifPermission] = useState(
    "Notification" in window ? Notification.permission : "unsupported"
  );

  function handleEnableNotifications() {
    if (!("Notification" in window)) return;
    Notification.requestPermission().then(setNotifPermission);
  }

  // Suscripciones en tiempo real a Firestore, solo cuando hay sesión iniciada
  useEffect(() => {
    if (!user || !bizId) return;
    const unsubServices = listenServices(setServices);
    const unsubAppts = listenAppointments(setAppointments);
    const sessionStart = Date.now();
    const unsubIncoming = listenIncomingPendingAppointments(sessionStart, (a) => {
      const giftCard = isGiftCardAppt(a);
      setApptNotifs(prev => [...prev, { id: a.id, clientName: a.clientName, dateKey: a.dateKey, start: a.start, giftCard }]);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(giftCard ? "Nuevo turno con gift card" : "Nuevo turno solicitado", {
          body: `${giftCard ? "Gift card · " : ""}${a.clientName} · ${a.dateKey} ${a.start}`,
          icon: "/mano-a-mano-agenda/favicon.ico",
        });
      }
    });
    const unsubClients = listenClients(setClients);
    const unsubAvail = listenAvailability(setAvailability);
    const unsubBiz = listenBusinessInfo((data) => {
      if (data) setBusinessInfoState(data);
      setBusinessName(data?.name || "");
      document.title = data?.name ? `${data.name} · Cupo` : "Cupo";
    });
    const unsubGiftCards = listenGiftCards(setGiftCards);
    const unsubCombos = listenCombos(setCombos);
    const unsubLocations = listenLocations(locs => setLocations(sortLocations(locs)));
    const unsubIncomingGiftCards = listenIncomingPendingGiftCards(sessionStart, (gc) => {
      setPurchaseNotifs(prev => [...prev, { id: gc.id, kind: "giftcard", label: `Gift card: ${gc.toName} · ${gc.serviceName}` }]);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Nueva gift card comprada", {
          body: `Para ${gc.toName} · ${gc.serviceName}`,
          icon: "/mano-a-mano-agenda/favicon.ico",
        });
      }
    });
    const unsubIncomingCombos = listenIncomingPendingCombos(sessionStart, (c) => {
      setPurchaseNotifs(prev => [...prev, { id: c.id, kind: "combo", label: `Combo: ${c.clientName} · ${c.serviceName} x${c.totalSessions}` }]);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Nuevo combo comprado", {
          body: `${c.clientName} · ${c.serviceName} x${c.totalSessions}`,
          icon: "/mano-a-mano-agenda/favicon.ico",
        });
      }
    });
    const unsubIncomingHistory = listenIncomingClientHistory(sessionStart, (e) => {
      const cancelled = e.eventType === "cancelado_cliente";
      const text = historyEventNotice(e);
      setHistoryNotifs(prev => [...prev, { id: e.id, cancelled, text }]);
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(cancelled ? "Turno cancelado" : "Turno reprogramado", {
          body: text,
          icon: "/mano-a-mano-agenda/favicon.ico",
        });
      }
    });
    return () => {
      unsubServices(); unsubAppts(); unsubIncoming(); unsubClients(); unsubAvail(); unsubBiz(); unsubGiftCards(); unsubCombos(); unsubLocations();
      unsubIncomingGiftCards(); unsubIncomingCombos(); unsubIncomingHistory();
    };
  }, [user, bizId]);

  // Una vez que la gift card o el combo dejan de estar pendientes (se activaron o se
  // eliminaron), la notificación correspondiente se borra sola.
  useEffect(() => {
    setPurchaseNotifs(prev => prev.filter(n => {
      if (n.kind === "giftcard") {
        const gc = giftCards.find(g => g.id === n.id);
        return !!gc && gc.status === "pending";
      }
      if (n.kind === "combo") {
        const c = combos.find(x => x.id === n.id);
        return !!c && c.status === "pending";
      }
      return true;
    }));
  }, [giftCards, combos]);

  if (bizLookupFailed) {
    return (
      <div style={{ ...styles.loadingScreen, flexDirection: "column", gap: 16, padding: 24, textAlign: "center" }}>
        <GoogleFontsLoader />
        <p style={{ fontSize: 15, color: "#2A2622", margin: 0 }}>No pudimos cargar tu agenda. Revisá tu conexión y probá de nuevo.</p>
        <button onClick={() => window.location.reload()} style={{ background: "#2A2622", color: "#fff", border: "none", borderRadius: 10, padding: "10px 18px", fontSize: 14, cursor: "pointer" }}>
          Reintentar
        </button>
      </div>
    );
  }

  if (!authChecked || (user && bizId === undefined)) {
    return (
      <div style={styles.loadingScreen}>
        <div style={styles.loadingMark} />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <GoogleFontsLoader />
        <LoginScreen />
      </>
    );
  }

  if (!bizId) {
    return (
      <>
        <GoogleFontsLoader />
        <NoBusinessScreen
          user={user}
          onLogout={handleLogout}
          onCreated={(id) => { setBusinessId(id); setBizId(id); }}
        />
      </>
    );
  }

  const isAdmin = bizId === DEFAULT_BUSINESS_ID;
  const subscription = subscriptionStatus(businessInfo);

  async function handleCreateAppt(appt) {
    if (subscription.state === "blocked") {
      throw new Error("Tu suscripción venció. Para crear turnos nuevos, pagala desde Negocio.");
    }
    return createAppointment(appt);
  }

  return (
    <div style={styles.app}>
      <GoogleFontsLoader />
      <div style={{ position: "sticky", top: 0, zIndex: 100 }}>
        <Header businessName={businessName} view={view} setView={setView} onLogout={handleLogout} pendingGiftCards={giftCards.filter(g => g.status === "pending").length} pendingCombos={combos.filter(c => c.status === "pending" || (c.status === "active" && c.expiresAt <= Date.now() + 7 * 24 * 60 * 60 * 1000)).length} pendingApptsList={appointments.filter(a => a.status === "pendiente")} onOpenAppt={(id) => { setView("agenda"); setOpenApptId(id); }} isAdmin={isAdmin} />
        <SubscriptionBanner status={subscription} onOpen={() => setView("negocio")} />
        {notifPermission === "default" && (
          <div
            onClick={handleEnableNotifications}
            style={{ background: "#2A2622", color: "#fff", padding: "10px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.2)" }}
          >
            <span style={{ fontSize: 13, fontWeight: 600 }}>🔔 Activar notificaciones de turnos y compras nuevas</span>
            <span style={{ fontSize: 12, opacity: 0.8 }}>Tocar para activar</span>
          </div>
        )}
        {apptNotifs.map(n => (
          <div
            key={n.id}
            onClick={() => {
              setApptNotifs(prev => prev.filter(x => x.id !== n.id));
              setView("agenda");
              setOpenApptId(n.id);
            }}
            style={{ background: "#B5654A", color: "#fff", padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.2)" }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{n.giftCard ? "Nuevo turno con gift card" : "Nuevo turno"}: {n.clientName} · {n.dateKey} {n.start}</span>
            <span style={{ fontSize: 20, lineHeight: 1, opacity: 0.8 }}>×</span>
          </div>
        ))}
        {historyNotifs.map(n => (
          <div
            key={n.id}
            onClick={() => {
              setHistoryNotifs(prev => prev.filter(x => x.id !== n.id));
              setView("clientes");
            }}
            style={{ background: n.cancelled ? "#A6483A" : "#6E7F5C", color: "#fff", padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.2)" }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{n.text}</span>
            <span style={{ fontSize: 20, lineHeight: 1, opacity: 0.8 }}>×</span>
          </div>
        ))}
        {purchaseNotifs.map(n => (
          <div
            key={n.id}
            onClick={() => {
              setPurchaseNotifs(prev => prev.filter(x => x.id !== n.id));
              setView(n.kind === "giftcard" ? "giftcards" : "combos");
            }}
            style={{ background: "#6E7F5C", color: "#fff", padding: "12px 16px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.2)" }}
          >
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{n.label}</span>
            <span style={{ fontSize: 20, lineHeight: 1, opacity: 0.8 }}>×</span>
          </div>
        ))}
      </div>
      <main style={styles.main}>
        {view === "admin" && isAdmin && <AdminView />}
        {businessInfo.createdAt && view !== "admin" && (
          <StartGuide businessInfo={businessInfo} services={services} availability={availability} setView={setView} />
        )}
        {view === "agenda" && (
          <AgendaView
            services={services}
            appointments={appointments}
            availability={availability}
            clients={clients}
            businessInfo={businessInfo}
            locations={locations}
            combos={combos}
            giftCards={giftCards}
            onCreateAppt={handleCreateAppt}
            onUpdateAppt={updateAppointment}
            onDeleteAppt={deleteAppointment}
            onAddSlot={addAvailabilitySlot}
            onRemoveSlot={removeAvailabilitySlot}
            onCloseDay={removeAvailabilitySlotsByIds}
            onAddSlotsBatch={addAvailabilitySlotsBatch}
            upsertClientByName={upsertClientByName}
            pendingGiftCards={giftCards.filter(g => g.status === "pending").length}
            onGoGiftCards={() => setView("giftcards")}
            openApptId={openApptId}
            onOpenApptHandled={() => setOpenApptId(null)}
            sharedContact={sharedContact}
            onSharedContactHandled={() => setSharedContact(null)}
          />
        )}
        {view === "clientes" && (
          <ClientesView
            clients={clients}
            appointments={appointments}
            services={services}
            combos={combos}
            onUpdateClient={updateClient}
            onDeleteClient={deleteClient}
            onAddClient={upsertClientByName}
            onOpenAppt={(id) => { setView("agenda"); setOpenApptId(id); }}
          />
        )}
        {view === "combos" && (
          <CombosView combos={combos} services={services} businessInfo={businessInfo} />
        )}
        {view === "servicios" && (
          <ServiciosView
            services={services}
            onAddService={addService}
            onUpdateService={updateService}
            onDeleteService={deleteService}
            locations={locations}
            businessInfo={businessInfo}
            onSaveBusinessInfo={setBusinessInfo}
          />
        )}
        {view === "negocio" && subscription.state !== "exempt" && (
          <SubscriptionSection businessId={bizId} businessInfo={businessInfo} status={subscription} />
        )}
        {view === "negocio" && (
          <NegocioView
            businessInfo={businessInfo}
            onSave={setBusinessInfo}
            appointments={appointments}
            clients={clients}
            services={services}
            locations={locations}
            onAddLocation={addLocation}
            onUpdateLocation={updateLocation}
            onDeleteLocation={deleteLocation}
          />
        )}
        {view === "giftcards" && (
          <GiftCardsView giftCards={giftCards} services={services} businessInfo={businessInfo} />
        )}
      </main>
    </div>
  );
}
