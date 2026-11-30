
document.addEventListener("DOMContentLoaded", () => {

    const splash = document.querySelector(".splash-screen");

    const loadingText = document.querySelector(".loading-text");

    // Primer mensaje
    loadingText.textContent = "Abriendo historias...";

    // Segundo mensaje
    setTimeout(() => {

        loadingText.textContent = "Explorando nuevos mundos...";

    }, 1000);

    // Tercer mensaje
    setTimeout(() => {

        loadingText.textContent = "Preparando tu aventura...";

    }, 2000);

    // Finalización de la carga
    setTimeout(() => {

        loadingText.textContent = "Bienvenido a Fantasy";

        loadingText.style.animation = "none";

        loadingText.style.color = "#F5C542";

        // Transición de salida
        setTimeout(() => {

            splash.classList.add("fade-out");

            // Redirección al Login
            setTimeout(() => {

                window.location.replace(
                    "/libros2/venta/index.html"
                );

            }, 800);

        }, 500);

    }, 3000);

});
