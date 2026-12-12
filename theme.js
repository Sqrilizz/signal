(function () {
  const key = "signal.theme";
  const themes = ["mistral", "scrapbook"];
  const link = document.getElementById("themeStyles");
  const buttons = Array.from(document.querySelectorAll("[data-theme]"));
  function apply(theme) {
    if (!themes.includes(theme)) theme = "mistral";
    link.href = `theme-${theme}.css`;
    document.documentElement.dataset.theme = theme;
    buttons.forEach((button) => {
      const active = button.dataset.theme === theme;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    try {
      localStorage.setItem(key, theme);
    } catch (error) {
      console.error(error);
    }
  }
  buttons.forEach((button) => {
    button.addEventListener("click", () => apply(button.dataset.theme));
  });
  let saved = "mistral";
  try {
    saved = localStorage.getItem(key) || "mistral";
  } catch (error) {
    saved = "mistral";
  }
  apply(saved);
})();
