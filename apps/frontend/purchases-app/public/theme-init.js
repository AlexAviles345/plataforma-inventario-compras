// Aplica el tema guardado antes del primer pintado para evitar un destello claro.
// Es un archivo aparte porque la CSP no permite scripts en línea.
(function () {
  try {
    var theme = localStorage.getItem('techdistribution.purchases.theme');
    var dark =
      theme === 'dark' ||
      (theme !== 'light' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (error) {
    // Sin almacenamiento local se queda el tema claro hasta que cargue la app.
  }
})();
