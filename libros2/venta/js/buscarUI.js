
document.addEventListener("DOMContentLoaded", () => {

    const formulario = document.getElementById("formBuscarLibro");

    const busqueda = document.getElementById("busqueda");

    const resultado = document.getElementById("resultado");

    const estadoBusqueda = document.getElementById("estadoBusqueda");

    const sugerencias = document.querySelectorAll(".sugerencia");

    const estadoInicial = resultado.innerHTML;


    // =========================================
    // EJECUTAR BÚSQUEDA
    // =========================================

    async function ejecutarBusqueda() {

        const texto = busqueda.value.trim();

        if (!texto) {

            restaurarEstado();

            busqueda.focus();

            return;

        }

        estadoBusqueda.textContent =
            `Resultados para "${texto}"`;

        try {

            // Ejecutar tu función original
            await buscarLibro();

        } catch (error) {

            console.error("Error al buscar libros:", error);

            estadoBusqueda.textContent =
                "No se pudo completar la búsqueda.";

            resultado.innerHTML = `

                <div class="buscar-estado-vacio">

                    <div class="estado-icono">

                        <i class="bi bi-exclamation-circle"></i>

                    </div>

                    <h3>Ocurrió un problema</h3>

                    <p>
                        No fue posible consultar los libros.
                        Intenta nuevamente.
                    </p>

                </div>

            `;

        }

    }


    // =========================================
    // ENVIAR FORMULARIO
    // =========================================

    formulario.addEventListener("submit", (event) => {

        event.preventDefault();

        ejecutarBusqueda();

    });


    // =========================================
    // SUGERENCIAS DE BÚSQUEDA
    // =========================================

    sugerencias.forEach((boton) => {

        boton.addEventListener("click", () => {

            busqueda.value = boton.dataset.busqueda;

            formulario.requestSubmit();

        });

    });


    // =========================================
    // RESTAURAR ESTADO INICIAL
    // =========================================

    function restaurarEstado() {

        resultado.innerHTML = estadoInicial;

        estadoBusqueda.textContent =
            "Encuentra el libro que estás buscando.";

    }

    busqueda.addEventListener("input", () => {

        if (!busqueda.value.trim()) {

            restaurarEstado();

        }

    });


    // =========================================
    // OPCIÓN DE ADMINISTRADOR
    // =========================================

    const adminBtn = document.getElementById("adminBtn");

    try {

        const usuario = JSON.parse(
            localStorage.getItem("usuario")
        );

        if (usuario && usuario.rol === "admin") {

            adminBtn.hidden = false;

            adminBtn.innerHTML = `

                <a class="nav-link" href="altaLibro.html">

                    <i class="bi bi-journal-plus"></i>

                    Alta Libro

                </a>

            `;

        }

    } catch (error) {

        console.error("Error al obtener el usuario:", error);

        adminBtn.hidden = true;

    }

});
