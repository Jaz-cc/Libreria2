/* =====================================================================
   openLibrary.js  —  Consumo de un servicio EXTERNO (API pública)
   https://openlibrary.org  (no requiere llave y permite CORS)
   1) /search.json   -> busca la obra por título y autor
   2) /works/{id}.json -> obtiene la sinopsis de la obra
   3) covers.openlibrary.org -> portada
   Las respuestas se procesan y se muestran en una ventana modal.
   ===================================================================== */
window.OpenLibrary = (function () {
  "use strict";

  const URL_BASE = "https://openlibrary.org";
  const cache = new Map(); // evita repetir la misma consulta

  async function obtenerJSON(url) {
    const controlador = new AbortController();
    const limite = setTimeout(() => controlador.abort(), 10000); // 10 s máximo
    try {
      const res = await fetch(url, { signal: controlador.signal });
      if (!res.ok) throw new Error(`Open Library respondió ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(limite);
    }
  }

  // Convierte la respuesta de Open Library en un objeto sencillo para la interfaz
  async function buscarFicha(titulo, autor) {
    const clave = `${titulo}|${autor}`.toLowerCase();
    if (cache.has(clave)) return cache.get(clave);

    const campos = "key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count,subject,language";
    const parametros = new URLSearchParams({ title: titulo, limit: "1", fields: campos, lang: "es" });
    if (autor) parametros.set("author", autor);

    let datos = await obtenerJSON(`${URL_BASE}/search.json?${parametros}`);

    // Si no hay coincidencia con autor, se intenta solo con el título
    if (!datos.docs?.length && autor) {
      parametros.delete("author");
      datos = await obtenerJSON(`${URL_BASE}/search.json?${parametros}`);
    }

    const doc = datos.docs?.[0];
    if (!doc) { cache.set(clave, null); return null; }

    // Segunda petición: la sinopsis está en el recurso de la obra
    let sinopsis = "";
    try {
      const obra = await obtenerJSON(`${URL_BASE}${doc.key}.json`);
      sinopsis = typeof obra.description === "string" ? obra.description : (obra.description?.value || "");
    } catch { /* la sinopsis es opcional */ }

    const ficha = {
      titulo: doc.title,
      autores: (doc.author_name || []).join(", "),
      anio: doc.first_publish_year || null,
      paginas: doc.number_of_pages_median || null,
      ediciones: doc.edition_count || null,
      temas: (doc.subject || []).slice(0, 6),
      idiomas: (doc.language || []).length,
      portada: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null,
      sinopsis: limpiarSinopsis(sinopsis),
      enlace: `${URL_BASE}${doc.key}`
    };
    cache.set(clave, ficha);
    return ficha;
  }

  // Quita enlaces en formato markdown y notas de fuente; recorta textos largos
  function limpiarSinopsis(texto) {
    if (!texto) return "";
    let limpio = texto
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\(\s*\[[^\]]*\]\[\d+\]\s*\)/g, "")   // ([source][1])
      .replace(/\[([^\]]+)\]\[\d+\]/g, "$1")            // [texto][1]
      .replace(/^\s*\[\d+\]:.*$/gm, "")                    // [1]: https://…
      .replace(/\r/g, "")
      .split(/\n-{3,}\n|\n\(\[source\]/i)[0]
      .trim();
    if (limpio.length > 700) limpio = limpio.slice(0, 700).replace(/\s+\S*$/, "") + "…";
    return limpio;
  }

  /* ---------- Vista: ventana con la ficha del libro ---------- */
  async function mostrarFicha(libro) {
    const { el, icono } = App;
    const ventana = App.modal({
      titulo: libro.Titulo,
      tamano: "modal-lg",
      cuerpo: el("div", { class: "text-center py-5" }, [
        el("div", { class: "spinner-border", style: "color:#B58B35", role: "status" }),
        el("p", { class: "mt-3 text-muted", text: "Consultando Open Library…" })
      ])
    });

    try {
      const ficha = await buscarFicha(libro.Titulo, libro.Autor);

      if (!ficha) {
        ventana.cuerpo.replaceChildren(el("p", { class: "text-center text-muted py-4",
          text: "Open Library no tiene información de este libro." }));
        return;
      }

      const dato = (etiqueta, valor) => valor
        ? el("div", { class: "col-6 col-md-3" }, [
            el("small", { class: "text-muted d-block", text: etiqueta }),
            el("strong", { text: String(valor) })
          ])
        : null;

      ventana.cuerpo.replaceChildren(
        el("div", { class: "row g-4" }, [
          el("div", { class: "col-md-4 text-center" },
            el("img", {
              src: ficha.portada || App.rutaPortada(libro.Imagen), alt: `Portada de ${ficha.titulo}`,
              style: "max-width:100%;max-height:300px;object-fit:contain;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.15)",
              onerror: e => { e.target.onerror = null; e.target.src = App.rutaPortada(libro.Imagen); }
            })),
          el("div", { class: "col-md-8" }, [
            el("p", { class: "mb-1 text-muted", text: ficha.autores || libro.Autor }),
            el("div", { class: "row g-3 my-2" }, [
              dato("Primera edición", ficha.anio),
              dato("Páginas (aprox.)", ficha.paginas),
              dato("Ediciones", ficha.ediciones),
              dato("Idiomas", ficha.idiomas || null)
            ]),
            el("h6", { class: "mt-3", text: "Sinopsis" }),
            el("p", { style: "white-space:pre-line;line-height:1.7",
              text: ficha.sinopsis || "Sin sinopsis disponible en Open Library." }),
            ficha.temas.length
              ? el("div", { class: "d-flex flex-wrap gap-2 mt-2" },
                  ficha.temas.map(t => el("span", { class: "badge rounded-pill",
                    style: "background:#F5EEDC;color:#7A5B1E;font-weight:500", text: t })))
              : null,
            el("p", { class: "mt-4 mb-0 small" }, [
              icono("box-arrow-up-right"), " ",
              el("a", { href: ficha.enlace, target: "_blank", rel: "noopener", text: "Ver en Open Library" }),
              el("span", { class: "text-muted", text: " · Datos de un servicio externo" })
            ])
          ])
        ])
      );
    } catch (error) {
      console.error("Open Library:", error);
      ventana.cuerpo.replaceChildren(el("div", { class: "text-center py-4" }, [
        el("p", { class: "text-muted",
          text: error.name === "AbortError"
            ? "Open Library tardó demasiado en responder."
            : "No fue posible consultar Open Library. Revisa tu conexión a internet." }),
        el("button", { class: "btn btn-outline-secondary btn-sm",
          onclick: () => { ventana.cerrar(); setTimeout(() => mostrarFicha(libro), 350); } }, "Reintentar")
      ]));
    }
  }

  return { buscarFicha, mostrarFicha };
})();
