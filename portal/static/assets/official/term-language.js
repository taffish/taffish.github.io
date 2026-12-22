/* Chinese navigation stays Chinese. Only switch verified, paired term definitions.
   Without JavaScript all published text remains in the ordinary HTML. */
(() => {
  const group = document.querySelector(".site-header .language-switch");
  if (!group) return;
  const pairs = [...document.querySelectorAll(".definition-text")].map(box => {
    const local = [...box.querySelectorAll("[lang]")].filter(n => n.closest(".definition-text") === box);
    return [local.filter(n => n.lang === "zh-Hans"), local.filter(n => n.lang === "en")];
  }).filter(([zh, en]) => zh.length && en.length);
  if (!pairs.length) return;
  const buttons = [...group.querySelectorAll("[data-lang-button]")];
  let language = "zh";
  const key = "taffish-hub-term-language";
  try { if (localStorage.getItem(key) === "en") language = "en"; } catch {}
  function show(value) {
    for (const [zh, en] of pairs) {
      zh.forEach(n => n.hidden = value !== "zh");
      en.forEach(n => n.hidden = value !== "en");
    }
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.langButton === value)));
  }
  for (const b of buttons) b.addEventListener("click", () => {
    show(b.dataset.langButton);
    try { localStorage.setItem(key, b.dataset.langButton); } catch {}
    window.dispatchEvent(new CustomEvent("taffish-language-change", {detail:{scope:"term-definitions"}}));
  });
  group.hidden = false;
  show(language);
})();
