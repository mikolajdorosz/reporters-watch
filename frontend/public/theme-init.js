/* Ustawia motyw przed pierwszym malowaniem (CSP: skrypt musi być zewnętrzny). */
(function () {
  var theme = "dark";
  try {
    var saved = window.localStorage.getItem("rw-theme");
    if (saved === "light" || saved === "dark") {
      theme = saved;
    } else if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: light)").matches
    ) {
      theme = "light";
    }
  } catch (error) {
    /* pamięć przeglądarki niedostępna: zostaje motyw domyślny */
  }
  document.documentElement.setAttribute("data-theme", theme);
})();
