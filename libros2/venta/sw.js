/* =====================================================================
   sw.js  —  Service Worker de Librería Fantasy
   ---------------------------------------------------------------------
   · Caché ESTÁTICO  : recursos esenciales (páginas, CSS, JS, CDN, imágenes base)
                       se descargan al instalar el Service Worker.
   · Caché DINÁMICO  : recursos que se consultan durante el uso
                       (portadas, fuentes, respuestas GET de la API, Open Library).
   · Estrategias:
       - Páginas, CSS y JS propios ..... caché primero, se actualiza en segundo plano
       - API (GET) ..................... red primero, si falla -> caché
       - Imágenes y fuentes ............ caché primero, si no -> red (y se guarda)
       - POST / PUT / DELETE ........... nunca se cachean (la cola offline vive en IndexedDB)
   · Background Sync: al recuperar conexión avisa a las páginas abiertas
     para que envíen las operaciones pendientes.
   ===================================================================== */

const VERSION = "v4"; // v4: sin cámara ni micrófono
const CACHE_ESTATICO = `fantasy-estatico-${VERSION}`;
const CACHE_DINAMICO = `fantasy-dinamico-${VERSION}`;
const LIMITE_DINAMICO = 120;           // máximo de entradas en el caché dinámico
const ORIGEN_API = "https://localhost:44367";

/* ---------- Recursos esenciales (rutas relativas a este archivo) ---------- */
const RECURSOS_ESTATICOS = [
  "./",
  "./index.html",
  "./login.html",
  "./registro.html",
  "./catalogo.html",
  "./buscar.html",
  "./carrito.html",
  "./pago.html",
  "./historial.html",
  "./altaLibro.html",
  "./sitiomapa.html",
  "./error404.html",
  "./splash.html",
  "./offline.html",

  "./css/estilo.css", "./css/auth.css", "./css/home.css", "./css/catalogo.css",
  "./css/buscar.css", "./css/carrito.css", "./css/pago.css", "./css/historial.css",
  "./css/altaLibro.css", "./css/sitiomapa.css", "./css/error.css", "./css/stySplash.css",

  "./js/core.js", "./js/localDB.js", "./js/login.js", "./js/auth.js", "./js/registro.js",
  "./js/libros.js", "./js/catalogoUI.js", "./js/openLibrary.js",
  "./js/buscar.js", "./js/buscarUI.js",
  "./js/carrito.js", "./js/pagoUI.js",
  "./js/historial.js", "./js/historialUI.js",
  "./js/altaProducto.js", "./js/vistaPreviaLibro.js",
  "./js/sitioMapa.js", "./js/splash.js", "./js/notificaciones.js", "./js/dispositivo.js",

  "./imagenes/Logo.png", "./imagenes/logout1.png",
  "./imagenes/1984.jfif", "./imagenes/alicia.jfif", "./imagenes/cien.jfif",
  "./imagenes/dracua.jfif", "./imagenes/franke.jfif", "./imagenes/harry.jfif",
  "./imagenes/hobbit.jfif", "./imagenes/orgullo.jfif", "./imagenes/principito.jfif",
  "./imagenes/quijote.jfif",

  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/css/bootstrap.min.css",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/js/bootstrap.bundle.min.js",
  "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.13.1/font/bootstrap-icons.min.css"
];

/* ======================= INSTALACIÓN: caché estático ======================= */
self.addEventListener("install", evento => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE_ESTATICO);
    // Se descargan uno por uno: si alguno falla, los demás sí se guardan
    const resultados = await Promise.allSettled(
      RECURSOS_ESTATICOS.map(url => cache.add(new Request(url, { cache: "reload" })))
    );
    resultados.forEach((r, i) => {
      if (r.status === "rejected") console.warn("[SW] No se pudo precachear:", RECURSOS_ESTATICOS[i]);
    });
    await self.skipWaiting(); // activa la nueva versión sin esperar
  })());
});

/* ================= ACTIVACIÓN: limpieza de versiones anteriores ================= */
self.addEventListener("activate", evento => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(
      nombres
        .filter(n => n.startsWith("fantasy-") && n !== CACHE_ESTATICO && n !== CACHE_DINAMICO)
        .map(n => caches.delete(n))
    );
    await self.clients.claim(); // controla las pestañas ya abiertas
  })());
});

/* =========================== INTERCEPCIÓN =========================== */
self.addEventListener("fetch", evento => {
  const peticion = evento.request;

  // Solo se cachean lecturas; las escrituras van directo a la red
  if (peticion.method !== "GET") return;

  const url = new URL(peticion.url);
  if (!url.protocol.startsWith("http")) return;

  // Reporte del servidor (MVC) y subida de imágenes: siempre en línea
  if (url.origin === ORIGEN_API && url.pathname.startsWith("/Reportes")) return;

  // 1) API propia -> red primero
  if (url.origin === ORIGEN_API && url.pathname.startsWith("/api/")) {
    evento.respondWith(redPrimero(peticion));
    return;
  }

  // 2) Navegación entre páginas -> caché primero con respaldo offline.html
  if (peticion.mode === "navigate") {
    evento.respondWith(paginaConRespaldo(evento, peticion));
    return;
  }

  // 3) Imágenes y fuentes (propias, de la API, CDN, Open Library) -> caché primero
  if (["image", "font"].includes(peticion.destination)) {
    evento.respondWith(cachePrimero(peticion));
    return;
  }

  // 4) CSS, JS y demás -> caché y actualización en segundo plano
  evento.respondWith(cacheYActualiza(evento, peticion));
});

/* ---------------------------- ESTRATEGIAS ---------------------------- */

// Red primero: datos siempre frescos; sin red se usa la última respuesta guardada
async function redPrimero(peticion) {
  const cache = await caches.open(CACHE_DINAMICO);
  try {
    const respuesta = await fetch(peticion);
    if (respuesta.ok) {
      await cache.put(peticion, respuesta.clone());
      limitarCache(CACHE_DINAMICO, LIMITE_DINAMICO);
    }
    return respuesta;
  } catch (error) {
    const guardada = await cache.match(peticion);
    if (guardada) {
      // Encabezado para que la página sepa que la respuesta viene del caché
      const cuerpo = await guardada.blob();
      const encabezados = new Headers(guardada.headers);
      encabezados.set("X-Desde-Cache", "1");
      return new Response(cuerpo, { status: 200, statusText: "OK (cache)", headers: encabezados });
    }
    throw error; // sin red y sin copia -> la página muestra el error / usa IndexedDB
  }
}

// Caché primero: lo guardado se entrega al instante; si no está, se pide y se guarda
async function cachePrimero(peticion) {
  const guardada = await caches.match(peticion, { ignoreVary: true });
  if (guardada) return guardada;
  try {
    const respuesta = await fetch(peticion);
    if (respuesta.ok || respuesta.type === "opaque") {
      const cache = await caches.open(CACHE_DINAMICO);
      await cache.put(peticion, respuesta.clone());
      limitarCache(CACHE_DINAMICO, LIMITE_DINAMICO);
    }
    return respuesta;
  } catch {
    // Imagen no disponible sin conexión -> portada genérica en SVG
    if (peticion.destination === "image") {
      return new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect width="200" height="280" rx="10" fill="#EFE9DD"/>' +
        '<text x="100" y="145" font-family="serif" font-size="16" fill="#B58B35" text-anchor="middle">Sin conexión</text></svg>',
        { headers: { "Content-Type": "image/svg+xml" } });
    }
    return Response.error();
  }
}

// Guarda la respuesta en el caché donde ya vivía el recurso (estático o dinámico)
async function guardarEnSuCache(peticion, respuesta) {
  const estatico = await caches.open(CACHE_ESTATICO);
  const enEstatico = await estatico.match(peticion, { ignoreSearch: peticion.mode === "navigate" });
  const cache = enEstatico ? estatico : await caches.open(CACHE_DINAMICO);
  await cache.put(peticion, respuesta);
  if (!enEstatico) limitarCache(CACHE_DINAMICO, LIMITE_DINAMICO);
}

// Caché y actualización: responde con la copia y descarga la nueva para la próxima vez
async function cacheYActualiza(evento, peticion) {
  const guardada = await caches.match(peticion);
  const actualizar = fetch(peticion)
    .then(async respuesta => {
      if (respuesta.ok || respuesta.type === "opaque") await guardarEnSuCache(peticion, respuesta.clone());
      return respuesta;
    })
    .catch(() => null);

  if (guardada) {
    evento.waitUntil(actualizar);
    return guardada;
  }
  return (await actualizar) || Response.error();
}

// Páginas: copia guardada (se actualiza en segundo plano) -> red -> offline.html
async function paginaConRespaldo(evento, peticion) {
  const guardada = await caches.match(peticion, { ignoreSearch: true });
  const desdeRed = fetch(peticion)
    .then(async respuesta => {
      if (respuesta.ok) await guardarEnSuCache(peticion, respuesta.clone());
      return respuesta;
    })
    .catch(() => null);

  if (guardada) {
    evento.waitUntil(desdeRed);
    return guardada;
  }
  return (await desdeRed) || (await caches.match("./offline.html")) || Response.error();
}

// Borra las entradas más antiguas cuando el caché dinámico crece demasiado
async function limitarCache(nombre, maximo) {
  const cache = await caches.open(nombre);
  const llaves = await cache.keys();
  if (llaves.length > maximo) {
    await cache.delete(llaves[0]);
    limitarCache(nombre, maximo);
  }
}

/* ======================= SINCRONIZACIÓN ======================= */
// Background Sync: el navegador dispara este evento cuando vuelve la conexión.
// El token de sesión vive en la página, así que se pide a las pestañas abiertas
// que envíen la cola guardada en IndexedDB.
self.addEventListener("sync", evento => {
  if (evento.tag === "sincronizar-pendientes") {
    evento.waitUntil(avisarClientes({ tipo: "SINCRONIZAR" }));
  }
});

async function avisarClientes(mensaje) {
  const clientes = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  clientes.forEach(c => c.postMessage(mensaje));
}

/* ======================= NOTIFICACIONES PUSH ======================= */
// El servidor envía un aviso sin contenido; el SW consulta qué mensaje mostrar
self.addEventListener("push", evento => {
  evento.waitUntil(mostrarPush(evento));
});

async function mostrarPush(evento) {
  let mensajes = [];

  if (evento.data) {
    // Por si algún día el servidor envía el contenido cifrado en el propio push
    try { mensajes = [evento.data.json()]; }
    catch { mensajes = [{ Titulo: "Librería Fantasy", Cuerpo: evento.data.text() }]; }
  } else {
    try {
      const suscripcion = await self.registration.pushManager.getSubscription();
      if (suscripcion) {
        const res = await fetch(`${ORIGEN_API}/api/notificaciones/pendientes?endpoint=${encodeURIComponent(suscripcion.endpoint)}`,
                                { cache: "no-store" });
        if (res.ok) mensajes = await res.json();
      }
    } catch (e) {
      console.warn("[SW] No se pudieron obtener los mensajes push:", e);
    }
  }

  // Con userVisibleOnly el navegador exige mostrar algo en cada push
  if (!mensajes.length) {
    mensajes = [{ Titulo: "Librería Fantasy", Cuerpo: "Tienes novedades en la tienda.", Url: "catalogo.html" }];
  }

  await Promise.all(mensajes.map(m => self.registration.showNotification(m.Titulo || "Librería Fantasy", {
    body: m.Cuerpo || "",
    icon: "imagenes/Logo.png",
    badge: "imagenes/Logo.png",
    tag: `push-${m.Id || Date.now()}`,
    data: { url: m.Url || "catalogo.html" },
    lang: "es-MX"
  })));
}

// Al tocar una notificación se abre (o enfoca) la página indicada
self.addEventListener("notificationclick", evento => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || "catalogo.html", self.registration.scope).href;

  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const misma = ventanas.find(v => v.url === destino);
    if (misma) return misma.focus();
    const cualquiera = ventanas.find(v => v.url.startsWith(self.registration.scope));
    if (cualquiera) {
      await cualquiera.focus();
      return cualquiera.navigate(destino);
    }
    return self.clients.openWindow(destino);
  })());
});

// Si el navegador renueva la suscripción, se avisa a las páginas para registrarla de nuevo
self.addEventListener("pushsubscriptionchange", evento => {
  evento.waitUntil(avisarClientes({ tipo: "RESUSCRIBIR_PUSH" }));
});

// Mensajes desde la página
self.addEventListener("message", evento => {
  const datos = evento.data || {};
  // Al cerrar sesión se borran las respuestas privadas de la API guardadas en caché
  if (datos.tipo === "LIMPIAR_API") {
    evento.waitUntil((async () => {
      const cache = await caches.open(CACHE_DINAMICO);
      const llaves = await cache.keys();
      await Promise.all(llaves
        .filter(r => r.url.startsWith(ORIGEN_API + "/api/"))
        .map(r => cache.delete(r)));
    })());
  }
});
