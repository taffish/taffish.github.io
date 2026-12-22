(() => {
  const key = "taffish-site-appearance";
  const chromeColor = document.querySelector('meta[name="theme-color"]');
  const modes = ["light", "dark"];
  const iconBase = document.currentScript.src;
  const icons = {light: "sun", dark: "moon"};
  const labels = {
    en: ["Appearance", "Light", "Dark"],
    zh: ["外观", "浅色", "深色"],
  };
  let mode = document.documentElement.dataset.palette || "light";
  let pageOnly = false;
  let picker;

  let transitionTimer;
  function apply(value, animate = false) {
    mode = modes.includes(value) ? value : "light";
    const dark = mode === "dark";
    const palette = dark ? "dark" : "light";
    const root = document.documentElement;
    if (animate && root.dataset.palette !== palette && document.body && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.setAttribute("data-theme-changing", "");
      // Establish the old palette before switching the palette.
      getComputedStyle(document.body).backgroundColor;
      clearTimeout(transitionTimer);
      transitionTimer = setTimeout(() => root.removeAttribute("data-theme-changing"), 300);
    }
    root.dataset.palette = palette;
    chromeColor.content = dark ? "#141a25" : "#fbfcff";
    if (picker) for (const button of picker.children) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    }
  }

  function translate() {
    const [name, ...options] = labels[document.documentElement.lang.startsWith("zh") ? "zh" : "en"];
    picker.setAttribute("aria-label", name);
    Array.from(picker.children).forEach((button, i) => {
      button.title = name + ": " + options[i];
      button.setAttribute("aria-label", options[i]);
    });
  }

  refresh();
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) refresh();
  });
  function refresh() {
    if (pageOnly) { apply(mode); return; }
    try { apply(localStorage.getItem(key)); } catch { apply(mode); }
  }
  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });

  document.addEventListener("DOMContentLoaded", () => {
    const languages = document.querySelector(".language-switch");
    picker = document.createElement("div");
    picker.className = "theme-picker";
    picker.setAttribute("role", "group");
    for (const value of modes) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.mode = value;
      const image = document.createElement("img");
      image.src = new URL("theme-" + icons[value] + ".svg", iconBase);
      image.alt = "";
      image.width = image.height = 18;
      button.append(image);
      button.addEventListener("click", () => {
        apply(value, true);
        try {
          localStorage.setItem(key, mode);
          pageOnly = false;
        } catch { pageOnly = true; }
      });
      picker.append(button);
    }
    translate();
    apply(mode);
    languages.before(picker);
    // The standalone 404 changes the document language without the main site's event.
    new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  });
})();
