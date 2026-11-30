
document.addEventListener("DOMContentLoaded", () => {

    const botones = document.querySelectorAll(".toggle-password");

    botones.forEach(boton => {

        boton.addEventListener("click", () => {

            const contenedor = boton.closest(".auth-input");

            const password = contenedor.querySelector("input");

            const icono = boton.querySelector("i");

            const mostrar = password.type === "password";

            password.type = mostrar ? "text" : "password";

            icono.classList.toggle("bi-eye", !mostrar);

            icono.classList.toggle("bi-eye-slash", mostrar);

            boton.setAttribute(
                "aria-label",
                mostrar
                    ? "Ocultar contraseña"
                    : "Mostrar contraseña"
            );

            boton.setAttribute(
                "aria-pressed",
                String(mostrar)
            );

        });

    });

});
