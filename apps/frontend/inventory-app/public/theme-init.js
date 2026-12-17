// Aplica el tema de la cuenta antes del primer pintado para evitar un destello.
// Es un archivo aparte porque la CSP no permite scripts en línea. El tema solo
// está guardado mientras hay sesión, y las pantallas de acceso siempre son claras.
(function () {
  try {
    var theme = localStorage.getItem('techdistribution.inventory.theme');
    var accessPage = /\/(login|sin-acceso)\/?$/.test(window.location.pathname);
    var dark =
      !accessPage &&
      (theme === 'dark' ||
        (theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches));
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (error) {
    // Sin almacenamiento local se queda el tema claro.
  }
})();
