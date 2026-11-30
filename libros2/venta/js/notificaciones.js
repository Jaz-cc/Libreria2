/* =====================================================================
   notificaciones.js  —  Notificaciones de Librería Fantasy
   ---------------------------------------------------------------------
   · Permiso: solo se pide cuando el usuario lo decide (campana del menú
     o tarjeta de sugerencia), nunca al cargar la página.
   · API Notification: avisos locales (compra, sincronización, sesión,
     favoritos con pocas piezas o de nuevo disponibles).
   · Push API: el navegador se suscribe con la llave VAPID del servidor;
     la API envía avisos aunque la tienda esté cerrada (sw.js los muestra).
   ===================================================================== */
window.Notificaciones = (function () {
  "use strict";

  const CLAVE_ACTIVAS = "fantasy.notif.activas";
  const CLAVE_PUSH = "fantasy.notif.push";
  const CLAVE_DESCARTADO = "fantasy.notif.descartado";
  const ICONO = "imagenes/Logo.png";

  const soportado = () => "Notification" in window;
  const pushSoportado = () => "serviceWorker" in navigator && "PushManager" in window;
  const permiso = () => (soportado() ? Notification.permission : "denied");
  const activas = () => localStorage.getItem(CLAVE_ACTIVAS) === "1";
  const pushActivo = () => localStorage.getItem(CLAVE_PUSH) === "1";
  const puedeNotificar = () => soportado() && permiso() === "granted" && activas();

  /* ======================= MOSTRAR NOTIFICACIÓN ======================= */
  // opciones: { cuerpo, url, etiqueta, soloSiOculta }
  async function notificar(titulo, opciones = {}) {
    if (!puedeNotificar()) return false;
    if (opciones.soloSiOculta && document.visibilityState === "visible") return false;

    const config = {
      body: opciones.cuerpo || "",
      icon: ICONO,
      badge: ICONO,
      tag: opciones.etiqueta,            // misma etiqueta = reemplaza a la anterior
      renotify: !!opciones.etiqueta,
      data: { url: opciones.url || "catalogo.html" },
      lang: "es-MX"
    };

    try {
      // Preferible: a través del Service Worker (funciona en móviles y permite manejar el clic en sw.js)
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) {
        await reg.showNotification(titulo, config);
        return true;
      }
    } catch (e) { console.warn("showNotification falló, se usa new Notification:", e); }

    // Respaldo: API Notification directa
    const n = new Notification(titulo, config);
    n.onclick = () => { window.focus(); if (opciones.url) location.href = opciones.url; n.close(); };
    return true;
  }

  /* ======================= PERMISO Y ACTIVACIÓN ======================= */
  async function activar() {
    if (!soportado()) {
      App.toast("Tu navegador no soporta notificaciones", "error");
      return false;
    }

    // Solicitud de autorización al usuario
    const resultado = await Notification.requestPermission();
    if (resultado !== "granted") {
      localStorage.removeItem(CLAVE_ACTIVAS);
      App.toast(resultado === "denied"
        ? "Bloqueaste las notificaciones. Puedes permitirlas desde el candado de la barra de direcciones."
        : "No se activaron las notificaciones", "error");
      actualizarBoton();
      return false;
    }

    localStorage.setItem(CLAVE_ACTIVAS, "1");
    localStorage.removeItem(CLAVE_DESCARTADO);
    actualizarBoton();

    await notificar("¡Notificaciones activadas! 🔔", {
      cuerpo: "Te avisaremos de tus compras, de libros nuevos y de tus favoritos.",
      etiqueta: "bienvenida"
    });

    App.toast("Notificaciones activadas", "ok");

    // Suscripción push (si falla, las notificaciones locales siguen funcionando)
    try {
      await conLimite(suscribirPush(), 15000);
      App.toast("Push activo: te avisaremos aunque la tienda esté cerrada", "ok");
    } catch (e) {
      console.warn("Push no disponible:", e);
      App.toast("Push no disponible: los avisos llegarán mientras la tienda esté abierta");
    }
    return true;
  }

  async function desactivar() {
    localStorage.removeItem(CLAVE_ACTIVAS);
    try { await cancelarPush(); } catch (e) { console.warn(e); }
    actualizarBoton();
    App.toast("Notificaciones desactivadas");
  }

  /* =========================== PUSH API =========================== */
  function base64UrlABytes(base64) {
    const relleno = "=".repeat((4 - (base64.length % 4)) % 4);
    const crudo = atob((base64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(crudo, c => c.charCodeAt(0));
  }

  // Evita que la interfaz espere indefinidamente al servicio push
  function conLimite(promesa, ms) {
    return Promise.race([promesa, new Promise((_, rechazar) =>
      setTimeout(() => rechazar(new Error("El servicio push no respondió")), ms))]);
  }

  async function suscribirPush() {
    if (!pushSoportado()) throw new Error("Push API no soportada");
    if (!navigator.onLine) throw new Error("Sin conexión");

    const { clave } = await App.api("/notificaciones/clave-publica");
    if (!clave) throw new Error("El servidor no tiene configurada la llave VAPID");

    const reg = await navigator.serviceWorker.ready;
    let suscripcion = await reg.pushManager.getSubscription();
    if (!suscripcion) {
      suscripcion = await reg.pushManager.subscribe({
        userVisibleOnly: true,                       // toda notificación push se muestra al usuario
        applicationServerKey: base64UrlABytes(clave)
      });
    }

    // Se registra en el servidor con el usuario actual: { endpoint, keys: { p256dh, auth } }
    await App.api("/notificaciones/suscripcion", { method: "POST", body: suscripcion.toJSON() });
    localStorage.setItem(CLAVE_PUSH, "1");
    sessionStorage.setItem("fantasy.notif.pushSincronizado", "1");
    return suscripcion;
  }

  async function cancelarPush() {
    localStorage.removeItem(CLAVE_PUSH);
    if (!pushSoportado()) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const suscripcion = await reg?.pushManager.getSubscription();
    if (!suscripcion) return;
    try {
      await App.api("/notificaciones/cancelar", { method: "POST", body: { endpoint: suscripcion.endpoint } });
    } catch { /* si falla, el servidor la borrará cuando el servicio push responda 410 */ }
    await suscripcion.unsubscribe();
  }

  // Al cerrar sesión: el navegador deja de recibir avisos del usuario que salió
  function alCerrarSesion() {
    if (!pushSoportado() || !App.token()) return;
    navigator.serviceWorker.getRegistration().then(reg => reg?.pushManager.getSubscription()).then(s => {
      if (!s) return;
      fetch(`${App.ORIGEN}/api/notificaciones/cancelar`, {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${App.token()}` },
        body: JSON.stringify({ endpoint: s.endpoint })
      }).catch(() => {});
    });
    sessionStorage.removeItem("fantasy.notif.pushSincronizado");
  }

  /* ===================== INTERFAZ: campana del menú ===================== */
  function crearBoton() {
    const ancla = document.getElementById("adminBtn");
    if (!ancla || document.getElementById("notifBtn") || !soportado()) return;
    const li = App.el("li", { class: "nav-item", id: "notifBtn" },
      App.el("a", { href: "#", class: "nav-link", onclick: e => { e.preventDefault(); abrirPanel(); } }));
    // Se coloca antes del menú de cuenta, que siempre va al final de la barra
    const cuenta = document.getElementById("menuCuenta") ||
                   document.querySelector('.navbar [onclick="cerrarSesion()"]')?.closest("li");
    if (cuenta) cuenta.before(li); else ancla.parentElement.append(li);
    actualizarBoton();
  }

  function actualizarBoton() {
    const enlace = document.querySelector("#notifBtn a");
    if (!enlace) return;
    const on = puedeNotificar();
    const bloqueadas = permiso() === "denied";
    enlace.replaceChildren(App.icono(on ? "bell-fill" : "bell-slash"), " Avisos");
    enlace.title = on ? "Notificaciones activadas" : bloqueadas ? "Notificaciones bloqueadas en el navegador" : "Activar notificaciones";
    enlace.setAttribute("aria-label", enlace.title);
  }

  function abrirPanel() {
    const { el } = App;

    if (!puedeNotificar() && permiso() !== "denied") { activar(); return; }

    if (permiso() === "denied") {
      App.modal({
        titulo: "Notificaciones bloqueadas",
        cuerpo: [
          el("p", { text: "Bloqueaste las notificaciones para esta tienda." }),
          el("p", { class: "text-muted small",
            text: "Para activarlas, haz clic en el candado junto a la dirección, cambia «Notificaciones» a «Permitir» y recarga la página." })
        ]
      });
      return;
    }

    const contenido = [
      el("p", {}, [App.icono("check-circle-fill"), " Las notificaciones están activadas en este navegador."]),
      el("p", { class: "small text-muted",
        text: pushActivo() ? "Push activo: recibirás avisos aunque la tienda esté cerrada."
                           : "Push no disponible: solo recibirás avisos mientras la tienda esté abierta." }),
      el("ul", { class: "small" }, [
        el("li", { text: "Confirmación de tus compras" }),
        el("li", { text: "Libros nuevos en el catálogo" }),
        el("li", { text: "Tus favoritos con pocas piezas o de nuevo disponibles" }),
        el("li", { text: "Cambios sincronizados al recuperar la conexión" }),
        el("li", { text: "Aviso antes de que expire tu sesión" })
      ])
    ];

    // Administrador: enviar un aviso push a todos los clientes
    let formAviso = null;
    if (App.usuario()?.rol === "admin") {
      const titulo = el("input", { class: "form-control mb-2", placeholder: "Título del aviso", maxlength: 120 });
      const cuerpo = el("textarea", { class: "form-control mb-2", rows: 2, placeholder: "Mensaje", maxlength: 400 });
      const resultado = el("small", { class: "text-muted" });
      formAviso = el("form", { class: "border-top pt-3 mt-3" }, [
        el("h6", { text: "Enviar aviso a los clientes (push)" }), titulo, cuerpo,
        el("button", { type: "submit", class: "btn btn-dark btn-sm" }, [App.icono("send"), " Enviar a todos"]), " ", resultado
      ]);
      formAviso.addEventListener("submit", async e => {
        e.preventDefault();
        resultado.textContent = "Enviando…";
        try {
          const r = await App.api("/notificaciones/enviar", { method: "POST",
            body: { titulo: titulo.value, cuerpo: cuerpo.value } });
          resultado.textContent = `Enviado a ${r.enviados} de ${r.suscriptores} navegador(es).`;
          titulo.value = ""; cuerpo.value = "";
        } catch (err) {
          resultado.textContent = err.message;
        }
      });
      contenido.push(formAviso);
    }

    const ventana = App.modal({
      titulo: "Notificaciones",
      cuerpo: contenido,
      pie: [
        el("button", { type: "button", class: "btn btn-outline-danger btn-sm",
          onclick: () => { ventana.cerrar(); desactivar(); } }, "Desactivar"),
        el("button", { type: "button", class: "btn btn-outline-secondary btn-sm",
          onclick: () => notificar("Notificación de prueba", { cuerpo: "Así se verán los avisos de Librería Fantasy.", etiqueta: "prueba" }) },
          "Probar notificación"),
        pushActivo()
          ? el("button", { type: "button", class: "btn btn-dark btn-sm", onclick: async () => {
              try { await App.api("/notificaciones/prueba", { method: "POST" }); App.toast("Push de prueba enviado: llegará en unos segundos", "ok"); }
              catch (err) { App.toast(err.message, "error"); }
            } }, "Probar push")
          : null
      ]
    });
  }

  // Tarjeta discreta que sugiere activar las notificaciones (una sola vez)
  function sugerir() {
    if (!soportado() || permiso() !== "default" || localStorage.getItem(CLAVE_DESCARTADO)) return;
    const { el } = App;
    const tarjeta = el("div", { role: "dialog", "aria-label": "Activar notificaciones",
      style: "position:fixed;right:20px;bottom:90px;z-index:2998;max-width:330px;background:#111;color:#F5F0E6;" +
             "border:1px solid #B58B35;border-radius:14px;padding:18px;box-shadow:0 12px 30px rgba(0,0,0,.3)" }, [
      el("strong", { style: "color:#D4B477" }, [App.icono("bell"), " ¿Te avisamos?"]),
      el("p", { class: "small my-2", text: "Recibe la confirmación de tus compras, libros nuevos y avisos de tus favoritos." }),
      el("div", { class: "d-flex gap-2" }, [
        el("button", { type: "button", class: "btn btn-sm", style: "background:#B58B35;color:#111",
          onclick: () => { tarjeta.remove(); activar(); } }, "Activar"),
        el("button", { type: "button", class: "btn btn-sm btn-outline-light",
          onclick: () => { localStorage.setItem(CLAVE_DESCARTADO, "1"); tarjeta.remove(); } }, "Ahora no")
      ])
    ]);
    document.body.append(tarjeta);
  }

  /* ======================= EVENTOS DEL SISTEMA ======================= */

  // 1) Compra realizada (si hay push, el servidor ya envía la confirmación)
  function compraRealizada(compraId, total) {
    if (pushActivo()) return;
    notificar("✅ Compra realizada", {
      cuerpo: `Tu pedido #${compraId} por ${App.moneda(total)} se registró. Toca para ver tu historial.`,
      url: "historial.html", etiqueta: `compra-${compraId}`
    });
  }

  // 2) Favoritos: pocas piezas o de nuevo disponibles (máx. un aviso por libro al día)
  function revisarFavoritos(librosActuales, librosAnteriores, favoritos) {
    if (!puedeNotificar() || !favoritos?.size) return;
    const clave = `fantasy.notif.favoritos.${App.usuario().id}`;
    let avisados = {};
    try { avisados = JSON.parse(localStorage.getItem(clave)) || {}; } catch { avisados = {}; }
    const hoy = new Date().toISOString().slice(0, 10);
    const antes = new Map((librosAnteriores || []).map(l => [l.Id, l.Stock]));

    for (const libro of librosActuales) {
      if (!favoritos.has(libro.Id)) continue;
      const stockAnterior = antes.get(libro.Id);
      let evento = null;
      if (stockAnterior === 0 && libro.Stock > 0) evento = "disponible";
      else if (libro.Stock > 0 && libro.Stock < 5) evento = "pocas";
      if (!evento || avisados[`${libro.Id}-${evento}`] === hoy) continue;

      avisados[`${libro.Id}-${evento}`] = hoy;
      notificar(evento === "disponible" ? "📗 ¡Tu favorito volvió!" : "⏳ Quedan pocas piezas", {
        cuerpo: evento === "disponible"
          ? `«${libro.Titulo}» vuelve a estar disponible (${libro.Stock} piezas).`
          : `Solo quedan ${libro.Stock} piezas de «${libro.Titulo}», uno de tus favoritos.`,
        url: "catalogo.html", etiqueta: `favorito-${libro.Id}`
      });
    }
    localStorage.setItem(clave, JSON.stringify(avisados));
  }

  // 3) Sesión por expirar (el token JWT dura 15 minutos)
  function programarAvisoSesion() {
    const token = App.token();
    if (!token) return;
    let expira;
    try { expira = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000; }
    catch { return; }

    const antes = expira - 2 * 60 * 1000 - Date.now();
    if (antes > 0) {
      setTimeout(() => {
        App.toast("Tu sesión expirará en 2 minutos. Guarda tus cambios.", "error");
        notificar("⌛ Tu sesión está por expirar", {
          cuerpo: "En 2 minutos tendrás que volver a iniciar sesión.",
          url: "login.html", etiqueta: "sesion", soloSiOculta: true
        });
      }, antes);
    }
  }

  // 4) Operaciones sin conexión sincronizadas (evento que lanza core.js)
  window.addEventListener("fantasy:sincronizado", e => {
    const { enviadas = 0, descartadas = 0 } = e.detail || {};
    if (!enviadas && !descartadas) return;
    notificar("🔄 Cambios sincronizados", {
      cuerpo: `${enviadas} cambio(s) que hiciste sin conexión ya se guardaron en tu cuenta` +
              (descartadas ? ` (${descartadas} ya no eran válidos).` : "."),
      url: "carrito.html", etiqueta: "sincronizacion", soloSiOculta: true
    });
  });

  // El Service Worker avisa si el navegador renovó la suscripción push
  navigator.serviceWorker?.addEventListener("message", e => {
    if (e.data?.tipo === "RESUSCRIBIR_PUSH" && puedeNotificar()) {
      suscribirPush().catch(err => console.warn("No se pudo renovar la suscripción push:", err));
    }
  });

  /* ============================ INICIO ============================ */
  document.addEventListener("DOMContentLoaded", () => {
    if (!App.token()) return;
    crearBoton();
    programarAvisoSesion();
    setTimeout(sugerir, 4000);

    // Si ya estaban activas, se vuelve a registrar la suscripción con el usuario actual
    if (puedeNotificar() && !sessionStorage.getItem("fantasy.notif.pushSincronizado")) {
      suscribirPush().catch(e => console.warn("Push no disponible:", e.message));
    }
  });

  return {
    soportado, permiso, activas: puedeNotificar, activar, desactivar, notificar,
    compraRealizada, revisarFavoritos, alCerrarSesion
  };
})();
