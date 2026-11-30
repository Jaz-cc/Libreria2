
document.addEventListener("DOMContentLoaded", () => {

    const formPago =
        document.getElementById("formPago");

    const nombreCliente =
        document.getElementById("nombreCliente");

    const tarjetaCliente =
        document.getElementById("tarjetaCliente");

    const cvvCliente =
        document.getElementById("cvvCliente");

    const previewNombre =
        document.getElementById("previewNombre");

    const totalPedido =
        document.getElementById("totalPedido");

    const btnConfirmarCompra =
        document.getElementById("btnConfirmarCompra");

    const adminBtn =
        document.getElementById("adminBtn");


    // =========================================
    // NOMBRE DE LA TARJETA DECORATIVA
    // =========================================

    nombreCliente.addEventListener("input", () => {

        const nombre = nombreCliente.value.trim();

        previewNombre.textContent =
            nombre
                ? nombre.toUpperCase()
                : "NOMBRE DEL TITULAR";

    });


    // =========================================
    // PERMITIR ÚNICAMENTE NÚMEROS
    // =========================================

    tarjetaCliente.addEventListener("input", () => {

        tarjetaCliente.value =
            tarjetaCliente.value
                .replace(/\D/g, "")
                .slice(0, 19);

    });

    cvvCliente.addEventListener("input", () => {

        cvvCliente.value =
            cvvCliente.value
                .replace(/\D/g, "")
                .slice(0, 4);

    });


    // =========================================
    // VALIDAR TOTAL DEL PEDIDO
    // =========================================

    function actualizarBotonCompra() {

        const texto = totalPedido.textContent.trim();

        const total = Number(
            texto.replace(/[^0-9.-]/g, "")
        );

        btnConfirmarCompra.disabled =
            !Number.isFinite(total) || total <= 0;

    }

    const observadorTotal = new MutationObserver(() => {

        actualizarBotonCompra();

    });

    observadorTotal.observe(totalPedido, {

        childList: true,
        characterData: true,
        subtree: true

    });

    actualizarBotonCompra();


    // =========================================
    // CONFIRMAR COMPRA
    // =========================================

    formPago.addEventListener("submit", (event) => {

        event.preventDefault();

        if (btnConfirmarCompra.disabled) {
            return;
        }

        if (typeof realizarCompra === "function") {

            realizarCompra();

        } else {

            console.error(
                "No se encontró la función realizarCompra()."
            );

        }

    });


    // =========================================
    // ERRORES VISUALES
    // =========================================

    const campos = [

        {
            input: "nombreCliente",
            error: "errorNombre"
        },

        {
            input: "direccionCliente",
            error: "errorDireccion"
        },

        {
            input: "tarjetaCliente",
            error: "errorTarjeta"
        },

        {
            input: "cvvCliente",
            error: "errorCvv"
        }

    ];

    campos.forEach(campo => {

        const input =
            document.getElementById(campo.input);

        const error =
            document.getElementById(campo.error);

        const contenedor =
            input.closest(".pago-input");

        function actualizarError() {

            const tieneError =
                error.textContent.trim() !== "";

            contenedor.classList.toggle(
                "input-error",
                tieneError
            );

            input.setAttribute(
                "aria-invalid",
                String(tieneError)
            );

        }

        const observador = new MutationObserver(
            actualizarError
        );

        observador.observe(error, {

            childList: true,
            characterData: true,
            subtree: true

        });

        actualizarError();

    });


    // =========================================
    // OPCIÓN DE ADMINISTRADOR
    // =========================================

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

        console.error(
            "Error al obtener el usuario:",
            error
        );

        adminBtn.hidden = true;

    }

});
