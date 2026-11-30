/* =====================================================================
   core.js  —  Utilidades compartidas para generar vistas en el cliente
   ---------------------------------------------------------------------
   - App.api(...)      : peticiones asíncronas (fetch) con token JWT
   - App.el(...)       : crea elementos del DOM de forma segura
   - App.toast(...)    : notificaciones sin recargar la página
   - App.skeleton(...) : estado de "cargando" mientras llega la respuesta
   - App.moneda(...)   : formato de precios en MXN
   Se carga ANTES que los demás scripts de cada página.
   ===================================================================== */
(function () {
  "use strict";

  const ORIGEN = "https://localhost:44367";
  const BASE = ORIGEN + "/api";

  /* ---------------- SESIÓN ---------------- */
  function usuario() {
    try { return JSON.parse(localStorage.getItem("usuario")); }
    catch { return null; }
  }
  function token() { return localStorage.getItem("token"); }

  function requiereSesion() {
    if (!token()) {
      window.location.href = "login.html";
      return false;
    }
    return true;
  }

  /* ---------------- PETICIONES ASÍNCRONAS ----------------
     App.api("/libro")                       -> GET
     App.api("/carrito", { method:"POST", body:{...} })
  ---------------------------------------------------------- */
  async function api(ruta, opciones = {}) {
    const headers = { "Authorization": `Bearer ${token()}` };
    const config = { method: opciones.method || "GET", headers };

    if (opciones.body !== undefined) {
      headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(opciones.body);
    }

    let res;
    try {
      res = await fetch(BASE + ruta, config);
    } catch (e) {
      // fetch solo lanza excepción cuando no hay red o el servidor no responde
      const error = new Error("Sin conexión con el servidor");
      error.sinConexion = true;
      throw error;
    }

    if (res.status === 401) {
      localStorage.removeItem("token");
      toast("Tu sesión expiró. Inicia sesión nuevamente.", "error");
      setTimeout(() => (window.location.href = "login.html"), 1500);
      throw new Error("No autorizado");
    }
    // Se procesa la respuesta: JSON, texto o vacía
    const texto = await res.text();
    let datos = null;
    try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }

    if (!res.ok) {
      // El servidor manda { mensaje }, { Message } o un texto
      const mensaje = (datos && (datos.mensaje || datos.Message)) ||
                      (typeof datos === "string" && datos) ||
                      `Error HTTP ${res.status}`;
      const error = new Error(mensaje);
      error.status = res.status;
      throw error;
    }
    return datos;
  }

  /* Sube una imagen (multipart/form-data) y devuelve la ruta guardada en el servidor */
  async function subirImagen(archivo) {
    const datos = new FormData();
    datos.append("imagen", archivo);
    let res;
    try {
      res = await fetch(BASE + "/libro/imagen", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token()}` },
        body: datos
      });
    } catch {
      const error = new Error("Sin conexión: subir imágenes requiere internet");
      error.sinConexion = true;
      throw error;
    }
    const texto = await res.text();
    let cuerpo = null;
    try { cuerpo = texto ? JSON.parse(texto) : null; } catch { cuerpo = texto; }

    if (res.status === 401) {
      localStorage.removeItem("token");
      setTimeout(() => (window.location.href = "login.html"), 2500);
      throw new Error("Tu sesión expiró. Inicia sesión de nuevo y vuelve a intentarlo.");
    }
    if (!res.ok) {
      throw new Error((typeof cuerpo === "string" && cuerpo) || cuerpo?.mensaje || cuerpo?.Message || "No se pudo subir la imagen");
    }
    return cuerpo.ruta;
  }

  /* Ventana modal de Bootstrap generada con JavaScript */
  function modal({ titulo, cuerpo, pie, tamano = "" }) {
    const contenidoCuerpo = el("div", { class: "modal-body" }, cuerpo);
    const elemento = el("div", { class: "modal fade", tabindex: "-1", "aria-hidden": "true" },
      el("div", { class: `modal-dialog modal-dialog-centered modal-dialog-scrollable ${tamano}` },
        el("div", { class: "modal-content", style: "border-radius:14px" }, [
          el("div", { class: "modal-header" }, [
            el("h5", { class: "modal-title", style: "font-family:'Cinzel',serif", text: titulo }),
            el("button", { type: "button", class: "btn-close", "data-bs-dismiss": "modal", "aria-label": "Cerrar" })
          ]),
          contenidoCuerpo,
          pie ? el("div", { class: "modal-footer" }, pie) : null
        ])));
    document.body.append(elemento);
    const instancia = new bootstrap.Modal(elemento);
    elemento.addEventListener("hidden.bs.modal", () => { instancia.dispose(); elemento.remove(); });
    instancia.show();
    return { elemento, cuerpo: contenidoCuerpo, cerrar: () => instancia.hide() };
  }

  /* ---------------- CREACIÓN DE ELEMENTOS ----------------
     App.el("div", { class:"x", onclick: fn }, [hijos...])
     Los textos se insertan con textContent (evita inyección de HTML).
  ---------------------------------------------------------- */
  function el(tag, attrs = {}, hijos = []) {
    const nodo = document.createElement(tag);

    for (const [clave, valor] of Object.entries(attrs)) {
      if (valor === null || valor === undefined || valor === false) continue;
      if (clave === "class") nodo.className = valor;
      else if (clave === "text") nodo.textContent = valor;
      else if (clave === "dataset") Object.assign(nodo.dataset, valor);
      else if (clave.startsWith("on")) nodo.addEventListener(clave.slice(2), valor);
      else if (valor === true) nodo.setAttribute(clave, "");
      else nodo.setAttribute(clave, valor);
    }

    [].concat(hijos).forEach(h => {
      if (h === null || h === undefined || h === false) return;
      nodo.append(h instanceof Node ? h : document.createTextNode(String(h)));
    });

    return nodo;
  }

  const icono = nombre => el("i", { class: `bi bi-${nombre}`, "aria-hidden": "true" });

  /* ---------------- FORMATO ---------------- */
  const formato = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  const moneda = n => formato.format(Number(n) || 0);

  function fecha(valor) {
    const d = new Date(valor);
    if (isNaN(d)) return String(valor ?? "");
    return d.toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" }) +
      " · " + d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  }

  const PORTADA_VACIA =
    "data:image/svg+xml;utf8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280" viewBox="0 0 200 280">' +
      '<rect width="200" height="280" rx="10" fill="#EFE9DD"/>' +
      '<text x="100" y="150" font-family="serif" font-size="18" fill="#B58B35" text-anchor="middle">Sin portada</text></svg>');

  // Portadas subidas al servidor ("/uploads/x.jpg") se piden a la API;
  // las antiguas (solo nombre de archivo) siguen en la carpeta local "imagenes".
  function rutaPortada(nombreImagen) {
    if (!nombreImagen) return PORTADA_VACIA;
    if (/^https?:\/\//.test(nombreImagen)) return nombreImagen;
    if (nombreImagen.startsWith("/")) return ORIGEN + nombreImagen;
    return `imagenes/${nombreImagen}`;
  }

  function portada(nombreImagen, alt) {
    return el("img", {
      src: rutaPortada(nombreImagen),
      alt: alt || "Portada del libro",
      loading: "lazy",
      onerror: e => { e.target.onerror = null; e.target.src = PORTADA_VACIA; }
    });
  }

  /* ---------------- ESTILOS DE APOYO (toast / skeleton / badge) ---------------- */
  const css = `
    .app-toasts{position:fixed;right:20px;bottom:20px;z-index:3000;display:flex;flex-direction:column;gap:10px;max-width:340px}
    .app-toast{display:flex;align-items:center;gap:10px;padding:13px 16px;border-radius:10px;background:#111;color:#F5F0E6;
      border-left:4px solid #B58B35;box-shadow:0 10px 30px rgba(0,0,0,.25);font-size:14px;animation:appToastIn .3s ease}
    .app-toast.error{border-left-color:#C0504D}.app-toast.ok{border-left-color:#4E9A6A}
    .app-toast.salir{opacity:0;transform:translateX(20px);transition:.3s}
    @keyframes appToastIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
    .app-skeleton{border-radius:15px;min-height:420px;background:linear-gradient(90deg,#F0ECE4 25%,#FAF7F1 50%,#F0ECE4 75%);
      background-size:200% 100%;animation:appShimmer 1.2s infinite}
    .app-skeleton.fila{min-height:150px;margin-bottom:15px}
    @keyframes appShimmer{to{background-position:-200% 0}}
    .app-badge{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:19px;padding:0 5px;margin-left:4px;
      border-radius:10px;background:#B58B35;color:#111;font-size:11px;font-weight:700;transition:transform .2s}
    .app-badge.pulso{transform:scale(1.35)}
    .app-saliendo{opacity:0!important;transform:scale(.96)!important;transition:opacity .3s,transform .3s!important}
    .app-barra{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:0 0 25px}
    .app-barra input,.app-barra select{padding:10px 14px;border:1px solid #DDD;border-radius:8px;font-size:14px;background:#fff}
    .app-barra input[type=search]{flex:1;min-width:200px}
    .app-barra label{display:inline-flex;gap:6px;align-items:center;font-size:14px;color:#555;cursor:pointer}
    .app-contador{margin-left:auto;font-size:13px;color:#777}
    mark.app-resaltado{background:#F5E3B5;padding:0 2px;border-radius:3px}
  `;
  document.head.append(el("style", { text: css }));

  /* ---------------- NOTIFICACIONES ---------------- */
  function toast(mensaje, tipo = "info") {
    let caja = document.querySelector(".app-toasts");
    if (!caja) {
      caja = el("div", { class: "app-toasts", role: "status", "aria-live": "polite" });
      document.body.append(caja);
    }
    const iconos = { ok: "check-circle", error: "exclamation-circle", info: "info-circle" };
    const t = el("div", { class: `app-toast ${tipo}` }, [icono(iconos[tipo] || "info-circle"), mensaje]);
    caja.append(t);
    setTimeout(() => { t.classList.add("salir"); setTimeout(() => t.remove(), 300); }, 3000);
  }

  /* ---------------- ESTADO DE CARGA ---------------- */
  function skeleton(contenedor, cantidad = 4, claseCol = "col-md-3 col-sm-6", fila = false) {
    contenedor.replaceChildren(
      ...Array.from({ length: cantidad }, () =>
        fila ? el("div", { class: "app-skeleton fila" })
             : el("div", { class: claseCol }, el("div", { class: "app-skeleton" })))
    );
  }

  /* Elimina un nodo con animación (sin recargar) */
  function quitarConAnimacion(nodo) {
    return new Promise(resolver => {
      nodo.classList.add("app-saliendo");
      setTimeout(() => { nodo.remove(); resolver(); }, 300);
    });
  }

  /* ---------------- CONTADOR DEL CARRITO EN EL NAVBAR ---------------- */
  function actualizarBadge(cantidad) {
    document.querySelectorAll('.navbar a.nav-link[href="carrito.html"]').forEach(link => {
      let badge = link.querySelector(".app-badge");
      if (!cantidad) { badge?.remove(); return; }
      if (!badge) { badge = el("span", { class: "app-badge" }); link.append(badge); }
      badge.textContent = cantidad;
      badge.classList.add("pulso");
      setTimeout(() => badge.classList.remove("pulso"), 200);
    });
  }

  async function refrescarBadge() {
    const u = usuario();
    if (!u || !token()) return;
    try {
      let items = [];
      try { items = await api(`/carrito/usuario/${u.id}`) || []; } catch { /* sin red y sin copia */ }
      items = await aplicarPendientesCarrito(items);
      actualizarBadge(items.reduce((s, i) => s + i.Cantidad, 0));
    } catch { /* silencioso */ }
  }

  /* ---------------- OPCIÓN DE ADMINISTRADOR ---------------- */
  function menuAdmin() {
    const li = document.getElementById("adminBtn");
    if (!li) return;
    const u = usuario();
    if (u && u.rol === "admin") {
      li.replaceChildren(el("a", { class: "nav-link", href: "altaLibro.html" }, [icono("journal-plus"), " Alta Libro"]));
      li.hidden = false;

      // Enlace al reporte generado en el servidor (ASP.NET MVC)
      if (!document.getElementById("reporteBtn")) {
        li.after(el("li", { class: "nav-item", id: "reporteBtn" },
          el("a", { class: "nav-link", href: ORIGEN + "/Reportes",
                    onclick: e => { e.preventDefault(); abrirReporte(); } },
             [icono("bar-chart-line"), " Reporte"])));
      }
    } else {
      li.hidden = true;
    }
  }

  /* Abre el reporte del servidor enviando el token por POST (no en la URL) */
  function abrirReporte() {
    const form = el("form", { method: "POST", action: ORIGEN + "/Reportes", target: "_blank", hidden: true },
      el("input", { type: "hidden", name: "token", value: token() || "" }));
    document.body.append(form);
    form.submit();
    form.remove();
  }

  /* =====================================================================
     FUNCIONAMIENTO OFFLINE
     ===================================================================== */

  /* ---------- Registro del Service Worker (sw.js, misma carpeta) ---------- */
  function registrarServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js")
      .then(reg => console.log("[SW] registrado con alcance:", reg.scope))
      .catch(err => console.warn("[SW] no se pudo registrar:", err));

    // El SW pide sincronizar cuando el navegador detecta conexión (Background Sync)
    navigator.serviceWorker.addEventListener("message", e => {
      if (e.data?.tipo === "SINCRONIZAR") sincronizar();
    });
  }

  const hayLocalDB = () => typeof window.LocalDB !== "undefined";

  /* ---------- Guardar una operación para después ---------- */
  async function encolar(op) {
    const u = usuario();
    if (!u || !hayLocalDB()) throw new Error("No se pudo guardar la operación sin conexión");
    await LocalDB.agregarPendiente({ ...op, usuarioId: u.id });
    actualizarIndicador();

    // Si el navegador soporta Background Sync, se agenda la sincronización
    try {
      const reg = await navigator.serviceWorker?.ready;
      await reg?.sync?.register("sincronizar-pendientes");
    } catch { /* no soportado: se usa el evento "online" */ }

    // Hay red pero el servidor no respondió: se reintenta en un momento
    if (navigator.onLine) setTimeout(sincronizar, 5000);
  }

  /* ---------- Combina el carrito del servidor con las operaciones pendientes ---------- */
  async function aplicarPendientesCarrito(items) {
    const u = usuario();
    if (!u || !hayLocalDB()) return items;
    let lista = (items || []).map(i => ({ ...i }));
    let pendientes = [];
    try { pendientes = await LocalDB.listarPendientes(u.id); } catch { return lista; }

    for (const op of pendientes) {
      if (op.tipo === "agregarCarrito") {
        const item = lista.find(i => i.LibroId === op.libroId);
        if (item) { item.Cantidad = Math.min(5, item.Cantidad + op.cantidad); item.pendiente = true; }
        else lista.push({ Id: `tmp-${op.libroId}`, UserId: u.id, LibroId: op.libroId, Cantidad: op.cantidad,
                          Precio: op.precio, Titulo: op.titulo, Imagen: op.imagen, pendiente: true });
      } else if (op.tipo === "cantidadCarrito") {
        const item = lista.find(i => i.Id === op.itemId);
        if (item) { item.Cantidad = op.cantidad; item.pendiente = true; }
      } else if (op.tipo === "eliminarCarrito") {
        lista = lista.filter(i => i.Id !== op.itemId);
      }
    }
    return lista;
  }

  /* ---------- Ejecuta una operación pendiente contra la API ---------- */
  async function ejecutarOperacion(op) {
    switch (op.tipo) {
      case "agregarCarrito": {
        // Se consulta el carrito actual para sumar en lugar de duplicar
        const carrito = await api(`/carrito/usuario/${op.usuarioId}`) || [];
        const existente = carrito.find(i => i.LibroId === op.libroId);
        if (existente) {
          return api(`/carrito/${existente.Id}`, { method: "PUT",
            body: { UserId: op.usuarioId, LibroId: op.libroId, Precio: existente.Precio,
                    Cantidad: Math.min(5, existente.Cantidad + op.cantidad) } });
        }
        return api("/carrito", { method: "POST",
          body: { UserId: op.usuarioId, LibroId: op.libroId, Cantidad: op.cantidad, Precio: op.precio } });
      }
      case "cantidadCarrito":
        return api(`/carrito/${op.itemId}`, { method: "PUT",
          body: { UserId: op.usuarioId, LibroId: op.libroId, Cantidad: op.cantidad, Precio: op.precio } });
      case "eliminarCarrito":
        return api(`/carrito/${op.itemId}`, { method: "DELETE" });
      default:
        console.warn("Operación desconocida, se descarta:", op);
    }
  }

  /* ---------- Sincronización: envía la cola en orden ---------- */
  let sincronizando = null;

  function sincronizar() {
    if (sincronizando) return sincronizando;          // evita dos sincronizaciones a la vez
    sincronizando = (async () => {
      const u = usuario();
      if (!u || !token() || !navigator.onLine || !hayLocalDB()) return { enviadas: 0, pendientes: 0 };

      let pendientes = [];
      try { pendientes = await LocalDB.listarPendientes(u.id); } catch { return { enviadas: 0, pendientes: 0 }; }
      if (pendientes.length === 0) return { enviadas: 0, pendientes: 0 };

      mostrarIndicador(`Sincronizando ${pendientes.length} operación(es)…`, "sync");
      let enviadas = 0, descartadas = 0;

      for (const op of pendientes) {
        try {
          await ejecutarOperacion(op);
          await LocalDB.eliminarPendiente(op.id);
          enviadas++;
        } catch (error) {
          if (error.sinConexion || error.status === 401 || !error.status || error.status >= 500) {
            break; // se reintenta después (sin red, sesión vencida o servidor caído)
          }
          // 4xx: la operación ya no es válida (p. ej. el producto se eliminó)
          await LocalDB.eliminarPendiente(op.id);
          descartadas++;
          console.warn("Operación descartada:", op, error.message);
        }
      }

      const restantes = (await LocalDB.listarPendientes(u.id)).length;
      if (enviadas) toast(`${enviadas} operación(es) hechas sin conexión se sincronizaron`, "ok");
      if (descartadas) toast(`${descartadas} operación(es) ya no eran válidas y se descartaron`, "error");
      if (enviadas || descartadas) {
        refrescarBadge();
        // Las páginas escuchan este evento para recargar sus datos con los Id reales
        window.dispatchEvent(new CustomEvent("fantasy:sincronizado", { detail: { enviadas, descartadas, restantes } }));
      }
      return { enviadas, pendientes: restantes };
    })().finally(() => { sincronizando = null; actualizarIndicador(); });
    return sincronizando;
  }

  /* ---------- Indicador de conexión / pendientes ---------- */
  function mostrarIndicador(texto, tipo) {
    let barra = document.getElementById("indicadorConexion");
    if (!barra) {
      barra = el("div", { id: "indicadorConexion", role: "status", "aria-live": "polite",
        style: "position:fixed;left:20px;bottom:20px;z-index:2999;display:flex;align-items:center;gap:8px;" +
               "padding:10px 16px;border-radius:30px;font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.2)" });
      document.body.append(barra);
    }
    const estilos = {
      offline: ["#3A2A0E", "#F5E3B5", "wifi-off"],
      pendiente: ["#111", "#D4B477", "cloud-arrow-up"],
      sync: ["#111", "#D4B477", "arrow-repeat"]
    }[tipo];
    barra.style.background = estilos[0];
    barra.style.color = estilos[1];
    barra.replaceChildren(icono(estilos[2]), texto);
    barra.hidden = false;
  }

  async function actualizarIndicador() {
    if (!document.body) return;
    let n = 0;
    const u = usuario();
    if (u && hayLocalDB()) {
      try { n = (await LocalDB.listarPendientes(u.id)).length; } catch { /* sin IndexedDB */ }
    }
    const barra = document.getElementById("indicadorConexion");
    if (!navigator.onLine) {
      mostrarIndicador(n ? `Sin conexión · ${n} operación(es) pendientes` : "Sin conexión · modo offline", "offline");
    } else if (n && !sincronizando) {
      mostrarIndicador(`${n} operación(es) pendientes de sincronizar`, "pendiente");
    } else if (!sincronizando && barra) {
      barra.hidden = true;
    }
  }

  window.addEventListener("online", () => {
    toast("Conexión recuperada", "ok");
    actualizarIndicador();
    sincronizar();
  });
  window.addEventListener("offline", () => {
    toast("Sin conexión: puedes seguir navegando con los datos guardados", "error");
    actualizarIndicador();
  });

  registrarServiceWorker();

  document.addEventListener("DOMContentLoaded", () => {
    menuAdmin();
    refrescarBadge();
    actualizarIndicador();
    sincronizar(); // por si quedaron operaciones de una visita anterior
  });

  window.App = {
    api, el, icono, moneda, fecha, portada, toast, skeleton,
    quitarConAnimacion, actualizarBadge, refrescarBadge,
    usuario, token, requiereSesion, rutaPortada, abrirReporte, ORIGEN,
    subirImagen, modal,
    encolar, sincronizar, aplicarPendientesCarrito, actualizarIndicador
  };
})();
