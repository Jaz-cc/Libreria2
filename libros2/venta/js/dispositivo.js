/* =====================================================================
   dispositivo.js  —  Acceso a recursos físicos del dispositivo
   ---------------------------------------------------------------------
   · Geolocalización (pago.html)   -> "Usar mi ubicación" llena la dirección
   · Vibración       (catálogo / pago) -> confirmación táctil en celulares
   Reglas de seguridad que se respetan:
   · La ubicación se solicita SOLO tras un clic del usuario.
   · Requiere contexto seguro (https o localhost); si no, se explica.
   · Si el usuario niega el permiso se muestra cómo volver a permitirlo.
   ===================================================================== */
window.Dispositivo = (function () {
  "use strict";

  const { el, icono } = App;

  const contextoSeguro = () => window.isSecureContext;

  // Estado del permiso (granted / denied / prompt) sin pedirlo
  async function estadoPermiso(nombre) {
    try { return (await navigator.permissions.query({ name: nombre })).state; }
    catch { return "desconocido"; } // no todos los navegadores lo soportan
  }

  const ayudaPermiso = recurso =>
    `Bloqueaste el acceso a ${recurso}. Para permitirlo, haz clic en el candado junto a la dirección, ` +
    `cambia «${recurso}» a «Permitir» y vuelve a intentarlo.`;

  /* ============================== VIBRACIÓN ============================== */
  function vibrar(patron = 60) {
    // Solo funciona en dispositivos con motor de vibración (celulares Android)
    if ("vibrate" in navigator && document.visibilityState === "visible") {
      try { navigator.vibrate(patron); } catch { /* ignorado */ }
    }
  }

  /* =========================== GEOLOCALIZACIÓN =========================== */
  function obtenerPosicion() {
    return new Promise((resolver, rechazar) =>
      navigator.geolocation.getCurrentPosition(resolver, rechazar, {
        enableHighAccuracy: true, timeout: 15000, maximumAge: 60000
      }));
  }

  // Convierte coordenadas en una dirección (OpenStreetMap / Nominatim)
  async function direccionDesdeCoordenadas(lat, lon) {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&accept-language=es&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("No se pudo convertir la ubicación en dirección");
    const datos = await res.json();
    const a = datos.address || {};
    const calle = [a.road, a.house_number].filter(Boolean).join(" ");
    const colonia = a.neighbourhood || a.suburb || a.quarter;
    const ciudad = a.city || a.town || a.village || a.municipality;
    const partes = [calle, colonia, ciudad, a.state, a.postcode ? `C.P. ${a.postcode}` : null].filter(Boolean);
    return partes.length ? partes.join(", ") : datos.display_name;
  }

  function prepararUbicacionEnPago() {
    const input = document.getElementById("direccionCliente");
    if (!input || document.getElementById("btnUbicacion")) return;

    const estado = el("small", { class: "d-block mt-1 text-muted", "aria-live": "polite" });
    const boton = el("button", {
      type: "button", id: "btnUbicacion", class: "btn btn-sm btn-outline-secondary mt-2",
      onclick: usarUbicacion
    }, [icono("crosshair"), " Usar mi ubicación actual"]);

    const campo = input.closest(".pago-field") || input.parentElement;
    const error = document.getElementById("errorDireccion");
    (error || campo.lastElementChild).before(boton, estado);

    if (!("geolocation" in navigator)) {
      boton.disabled = true;
      estado.textContent = "Tu navegador no permite obtener la ubicación.";
      return;
    }

    async function usarUbicacion() {
      if (!contextoSeguro()) {
        estado.textContent = "La ubicación solo funciona en https o en localhost.";
        return;
      }
      if (await estadoPermiso("geolocation") === "denied") {
        estado.textContent = ayudaPermiso("Ubicación");
        return;
      }

      boton.disabled = true;
      estado.textContent = "Obteniendo tu ubicación… (el navegador te pedirá permiso)";
      try {
        // 1) Hardware / servicio de ubicación del dispositivo
        const pos = await obtenerPosicion();
        const { latitude, longitude, accuracy } = pos.coords;
        estado.textContent = "Ubicación obtenida, buscando la dirección…";

        // 2) Coordenadas -> dirección legible
        let direccion;
        try {
          direccion = await direccionDesdeCoordenadas(latitude, longitude);
        } catch {
          direccion = `Coordenadas ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
        }

        input.value = direccion;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const errorDireccion = document.getElementById("errorDireccion");
        if (errorDireccion) errorDireccion.textContent = "";

        estado.replaceChildren(
          icono("check-circle"),
          ` Dirección aproximada (±${Math.round(accuracy)} m). Revísala y agrega número interior si hace falta. `,
          el("a", { href: `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=18/${latitude}/${longitude}`,
                    target: "_blank", rel: "noopener", text: "Ver en el mapa" })
        );
        vibrar(40);
      } catch (e) {
        const mensajes = {
          1: ayudaPermiso("Ubicación"),
          2: "No se pudo determinar tu ubicación. Revisa que el GPS o el Wi-Fi estén activos.",
          3: "La ubicación tardó demasiado. Inténtalo de nuevo."
        };
        estado.textContent = mensajes[e.code] || "No se pudo obtener la ubicación.";
      } finally {
        boton.disabled = false;
      }
    }
  }

  /* ============================== INICIO ============================== */
  document.addEventListener("DOMContentLoaded", () => {
    prepararUbicacionEnPago();
  });

  return { vibrar, estadoPermiso };
})();
