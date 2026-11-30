// Configuración API
// Se renombra para no chocar con la constante API de otros scripts
const API_AUTH = "https://localhost:44367/api/";

let timeout;

function resetTimer() {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
        if (!localStorage.getItem("token")) return; // sin sesión no hay nada que expirar
        localStorage.removeItem("token");
        alert("Sesión expirada");
        window.location.href = "login.html";
    }, 15 * 60 * 1000);
}

document.onmousemove = resetTimer;
document.onkeypress = resetTimer;
window.onload = resetTimer;

// Autentificación, obtiene credenciales desde el formulario, envia la peticion al back
// guarda la secion, redirige al catalogo si es existoso
async function login() {
  const usuario = document.getElementById("usuario").value;
  const password = document.getElementById("password").value;
  const mensaje = document.getElementById("mensaje");

  try {
    //peticion al ep de autentificación
    const res = await fetch(`${API_AUTH}auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ usuario, password })
    });
    //validacion de credenciales incorrectas
    if (!res.ok) {
      mensaje.innerText = "Credenciales incorrectas";
      return;
    }
    // respuesta del servidor, datos del usuario
    const data = await res.json();

    //GUARDA TOKEN Y USUARIO
    localStorage.setItem("token", data.token);
    localStorage.setItem("usuario", JSON.stringify(data.usuario));
    console.log("Respuesta completa:", data);
    console.log("TOKEN:", data.token);
    console.log("USUARIO:", data.usuario);

    //redireccion al catalogo
    window.location.href = "catalogo.html";

  } catch (error) {
    // error de red o del servidor
    mensaje.innerText = navigator.onLine
      ? "Error del servidor"
      : "Sin conexión: necesitas internet para iniciar sesión";
  }
}

function cerrarSesion() {
  // Este navegador deja de recibir notificaciones push del usuario que sale
  window.Notificaciones?.alCerrarSesion();

  // Eliminar datos de sesión
  localStorage.removeItem("token");
  localStorage.removeItem("usuario");

  // Se borran del caché del Service Worker las respuestas privadas de la API
  navigator.serviceWorker?.controller?.postMessage({ tipo: "LIMPIAR_API" });

  // Opcional: limpiar todo (si guardas más cosas)
  // localStorage.clear();

  // Redirigir al login
  window.location.href = "./login.html";
}

// Registro del Service Worker en las páginas que no cargan core.js (inicio, login, mapa)
if ("serviceWorker" in navigator && !window.App) {
  navigator.serviceWorker.register("sw.js").catch(err => console.warn("[SW] no se pudo registrar:", err));
}


/* =====================================================================
   MENÚ DE CUENTA EN LA BARRA DE NAVEGACIÓN
   - Al pasar el cursor (hover), con el teclado (foco) o con un toque se
     despliega un panel:
       · Sin sesión  -> botón «Iniciar sesión» (y «Crear cuenta»)
       · Con sesión  -> nombre del usuario y botón «Salir»
   - Reemplaza al botón fijo «Salir» que traía cada página.
   ===================================================================== */
(function () {
  "use strict";

  function sesionActual() {
    const token = localStorage.getItem("token");
    let usuario = null;
    try { usuario = JSON.parse(localStorage.getItem("usuario")); } catch { usuario = null; }
    if (!token || !usuario) return null;

    // Si el token JWT ya venció se considera que no hay sesión
    try {
      const datos = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (datos.exp && datos.exp * 1000 < Date.now()) return null;
    } catch { /* token sin formato JWT: se respeta */ }
    return usuario;
  }

  function nuevo(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto) e.textContent = texto;
    return e;
  }

  function conIcono(tag, clase, iconoBi, texto) {
    const e = nuevo(tag, clase);
    const i = nuevo("i", "bi bi-" + iconoBi);
    i.setAttribute("aria-hidden", "true");
    e.append(i, " " + texto);
    return e;
  }

  function estilos() {
    if (document.getElementById("estilosMenuCuenta")) return;
    const css = nuevo("style");
    css.id = "estilosMenuCuenta";
    css.textContent = `
      .menu-cuenta { position: relative; }
      .menu-cuenta-disparador { display:inline-flex; align-items:center; gap:8px; background:transparent;
        border:1px solid rgba(212,180,119,.55); color:#F5F0E6; border-radius:30px; padding:6px 14px 6px 8px;
        font-size:14px; cursor:pointer; transition:border-color .2s, background .2s; }
      .menu-cuenta-disparador:hover, .menu-cuenta.abierto .menu-cuenta-disparador,
      .menu-cuenta:focus-within .menu-cuenta-disparador { border-color:#D4B477; background:rgba(212,180,119,.12); }
      .menu-cuenta-avatar { width:28px; height:28px; border-radius:50%; display:inline-flex; align-items:center;
        justify-content:center; background:#B58B35; color:#111; font-weight:700; font-size:13px; }
      .menu-cuenta-flecha { font-size:11px; transition:transform .2s; }
      .menu-cuenta:hover .menu-cuenta-flecha, .menu-cuenta.abierto .menu-cuenta-flecha { transform:rotate(180deg); }
      /* padding-top crea un "puente" para que el panel no se cierre al bajar el cursor */
      .menu-cuenta-panel { position:absolute; right:0; top:100%; padding-top:10px; min-width:250px; z-index:1050;
        opacity:0; visibility:hidden; transform:translateY(-6px); transition:opacity .2s, transform .2s, visibility .2s; }
      .menu-cuenta:hover .menu-cuenta-panel, .menu-cuenta:focus-within .menu-cuenta-panel,
      .menu-cuenta.abierto .menu-cuenta-panel { opacity:1; visibility:visible; transform:none; }
      .menu-cuenta-caja { background:#111; border:1px solid #B58B35; border-radius:14px; padding:18px;
        box-shadow:0 14px 34px rgba(0,0,0,.35); color:#F5F0E6; text-align:left; }
      .menu-cuenta-caja strong { display:block; color:#D4B477; font-size:15px; }
      .menu-cuenta-caja small { display:block; color:#A9A296; font-size:12px; margin:4px 0 14px; }
      .menu-cuenta-accion { display:flex; width:100%; align-items:center; justify-content:center; gap:8px;
        padding:9px 12px; border-radius:8px; font-size:14px; font-weight:600; text-decoration:none; cursor:pointer;
        border:1px solid #B58B35; transition:background .2s, color .2s; }
      .menu-cuenta-accion.principal { background:#B58B35; color:#111 !important; }
      .menu-cuenta-accion.principal:hover { background:#D4B477; }
      .menu-cuenta-accion.secundaria { background:transparent; color:#D4B477 !important; margin-top:8px; }
      .menu-cuenta-accion.secundaria:hover { background:rgba(212,180,119,.12); }
      .menu-cuenta-accion.salir { background:transparent; color:#F2B8B5 !important; border-color:#C0504D; margin-top:12px; }
      .menu-cuenta-accion.salir:hover { background:#C0504D; color:#fff !important; }
      .menu-cuenta-enlaces a { display:block; color:#F5F0E6 !important; text-decoration:none; font-size:13px; padding:6px 4px; border-radius:6px; }
      .menu-cuenta-enlaces a:hover { color:#D4B477 !important; background:rgba(255,255,255,.05); }
      .menu-cuenta-rol { display:inline-block; margin-left:6px; padding:1px 8px; border-radius:10px; font-size:10px;
        background:#3A2A0E; color:#D4B477; vertical-align:middle; }
      @media (max-width: 991.98px) {
        .menu-cuenta { margin-top:8px; }
        .menu-cuenta-panel { position:static; padding-top:8px; display:none; opacity:1; visibility:visible; transform:none; }
        .menu-cuenta.abierto .menu-cuenta-panel { display:block; }
        .menu-cuenta:hover .menu-cuenta-panel { display:none; }
        .menu-cuenta.abierto:hover .menu-cuenta-panel { display:block; }
      }
    `;
    document.head.append(css);
  }

  function crearMenuCuenta() {
    // Se ubica el botón «Salir» original de la barra
    const original = document.querySelector('.navbar [onclick="cerrarSesion()"]');
    const li = original?.closest("li");
    if (!li || document.getElementById("menuCuenta")) return;

    estilos();
    const usuario = sesionActual();

    li.id = "menuCuenta";
    li.className = "nav-item menu-cuenta";
    li.replaceChildren();

    // ---- Disparador ----
    const disparador = nuevo("button", "menu-cuenta-disparador");
    disparador.type = "button";
    disparador.setAttribute("aria-haspopup", "true");
    disparador.setAttribute("aria-expanded", "false");
    disparador.setAttribute("aria-controls", "panelCuenta");

    const avatar = nuevo("span", "menu-cuenta-avatar");
    if (usuario) avatar.textContent = (usuario.usuario || "U").charAt(0).toUpperCase();
    else avatar.append(nuevo("i", "bi bi-person"));
    const flecha = nuevo("i", "bi bi-chevron-down menu-cuenta-flecha");
    disparador.append(avatar, usuario ? (usuario.usuario || "Mi cuenta") : "Cuenta", flecha);

    // ---- Panel ----
    const panel = nuevo("div", "menu-cuenta-panel");
    panel.id = "panelCuenta";
    const caja = nuevo("div", "menu-cuenta-caja");
    panel.append(caja);

    if (usuario) {
      const nombre = nuevo("strong", null, `Hola, ${usuario.usuario || "lector"}`);
      if (usuario.rol === "admin") nombre.append(nuevo("span", "menu-cuenta-rol", "ADMIN"));
      const enlaces = nuevo("div", "menu-cuenta-enlaces");
      const carrito = conIcono("a", null, "bag", "Mi carrito"); carrito.href = "carrito.html";
      const historial = conIcono("a", null, "clock-history", "Mis compras"); historial.href = "historial.html";
      enlaces.append(carrito, historial);

      const salir = conIcono("button", "menu-cuenta-accion salir", "box-arrow-right", "Salir");
      salir.type = "button";
      salir.addEventListener("click", cerrarSesion);

      caja.append(nombre, nuevo("small", null, "Sesión iniciada en este dispositivo"), enlaces, salir);
    } else {
      const entrar = conIcono("a", "menu-cuenta-accion principal", "box-arrow-in-right", "Iniciar sesión");
      entrar.href = "login.html";
      const registro = conIcono("a", "menu-cuenta-accion secundaria", "person-plus", "Crear cuenta");
      registro.href = "registro.html";
      caja.append(nuevo("strong", null, "¡Bienvenido a Fantasy!"),
                  nuevo("small", null, "Inicia sesión para comprar y consultar tus pedidos."),
                  entrar, registro);
    }

    li.append(disparador, panel);

    // ---- Interacción: clic/toque (celulares) y teclado; el hover lo maneja el CSS ----
    const alternar = abrir => {
      li.classList.toggle("abierto", abrir);
      disparador.setAttribute("aria-expanded", String(abrir));
    };
    disparador.addEventListener("click", () => alternar(!li.classList.contains("abierto")));
    li.addEventListener("mouseenter", () => disparador.setAttribute("aria-expanded", "true"));
    li.addEventListener("mouseleave", () => { if (!li.classList.contains("abierto")) disparador.setAttribute("aria-expanded", "false"); });
    document.addEventListener("click", e => { if (!li.contains(e.target)) alternar(false); });
    li.addEventListener("keydown", e => {
      if (e.key === "Escape") { alternar(false); disparador.blur(); }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", crearMenuCuenta);
  else crearMenuCuenta();
})();
