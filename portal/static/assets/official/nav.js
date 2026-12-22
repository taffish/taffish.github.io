window.lensHeader=doc=>{ const n=doc.querySelector("[data-lens-nav]");if(!n)return;const temp=doc.createElement("template"); temp.innerHTML=({"en":"<a class=\"skip\" href=\"#content\">Skip to content</a><nav class=\"resource-links\" id=\"resource-navigation\" aria-label=\"Project resources\">\n      <a href=\"https://github.com/taffish/taffish#quick-install\" target=\"_blank\" rel=\"noopener noreferrer\"><span>Installation guide</span> <span aria-hidden=\"true\">↗</span></a>\n      <a href=\"https://taffish.com/\" target=\"_blank\" rel=\"noopener noreferrer\"><span>Project website</span> <span aria-hidden=\"true\">↗</span></a>\n      <a href=\"https://github.com/taffish/taffish-docs\" target=\"_blank\" rel=\"noopener noreferrer\"><span>Docs</span> <span aria-hidden=\"true\">↗</span></a>\n    </nav>\n    <header class=\"site-header\" data-elevated=\"false\">\n      <a class=\"brand\" href=\"../../../../../index.html\" aria-label=\"TAFFISH Hub home\">\n        <img src=\"../../../../../../assets/official/taffish-logo.webp\" alt=\"\" width=\"48\" height=\"48\">\n        <span>TAFFISH Hub</span>\n      </a>\n      <nav class=\"nav-links\" id=\"primary-navigation\" aria-label=\"Primary navigation\">\n        <a href=\"../../../../../index.html\">Home</a>\n        <a href=\"../../../../../browse/index.html\">Browse</a>\n        <a href=\"../../../../../flows/index.html\">Flows</a>\n        <a href=\"../../../../../tasks/index.html\">Usage dictionary</a>\n      </nav>\n      <div class=\"header-actions\">\n        <button class=\"nav-toggle\" type=\"button\" aria-controls=\"primary-navigation\" aria-expanded=\"false\" aria-label=\"Menu\" title=\"Menu\" data-label-en=\"Menu\" data-label-zh=\"菜单\" hidden>\n          <img src=\"../../../../../../assets/official/menu.svg\" alt=\"\" width=\"24\" height=\"24\">\n        </button>\n        <div class=\"language-switch\" role=\"group\" aria-label=\"Language\">\n          <a class=\"lang-button\" data-locale=\"en\" hreflang=\"en\" lang=\"en\" aria-current=\"true\" href=\"#\">EN</a>\n          <a class=\"lang-button\" data-locale=\"zh\" hreflang=\"zh\" lang=\"zh\" aria-current=\"false\" href=\"#\">中文</a>\n        </div>\n        <a class=\"icon-link\" href=\"https://github.com/taffish\" aria-label=\"TAFFISH on GitHub\" target=\"_blank\" rel=\"noopener noreferrer\">\n          <img src=\"../../../../../../assets/official/github.webp\" alt=\"\" width=\"24\" height=\"24\">\n        </a>\n      </div>\n    </header>","zh":"<a class=\"skip\" href=\"#content\">跳到正文</a><nav class=\"resource-links\" id=\"resource-navigation\" aria-label=\"项目资源\">\n      <a href=\"https://github.com/taffish/taffish#quick-install\" target=\"_blank\" rel=\"noopener noreferrer\"><span>安装指南</span> <span aria-hidden=\"true\">↗</span></a>\n      <a href=\"https://taffish.com/\" target=\"_blank\" rel=\"noopener noreferrer\"><span>项目官网</span> <span aria-hidden=\"true\">↗</span></a>\n      <a href=\"https://github.com/taffish/taffish-docs\" target=\"_blank\" rel=\"noopener noreferrer\"><span>文档</span> <span aria-hidden=\"true\">↗</span></a>\n    </nav>\n    <header class=\"site-header\" data-elevated=\"false\">\n      <a class=\"brand\" href=\"../../../../../index.html\" aria-label=\"TAFFISH Hub 首页\">\n        <img src=\"../../../../../../assets/official/taffish-logo.webp\" alt=\"\" width=\"48\" height=\"48\">\n        <span>TAFFISH Hub</span>\n      </a>\n      <nav class=\"nav-links\" id=\"primary-navigation\" aria-label=\"主导航\">\n        <a href=\"../../../../../index.html\">首页</a>\n        <a href=\"../../../../../browse/index.html\">浏览应用</a>\n        <a href=\"../../../../../flows/index.html\">工作流</a>\n        <a href=\"../../../../../tasks/index.html\">用法词典</a>\n      </nav>\n      <div class=\"header-actions\">\n        <button class=\"nav-toggle\" type=\"button\" aria-controls=\"primary-navigation\" aria-expanded=\"false\" aria-label=\"菜单\" title=\"菜单\" data-label-en=\"Menu\" data-label-zh=\"菜单\" hidden>\n          <img src=\"../../../../../../assets/official/menu.svg\" alt=\"\" width=\"24\" height=\"24\">\n        </button>\n        <div class=\"language-switch\" role=\"group\" aria-label=\"语言选择\">\n          <a class=\"lang-button\" data-locale=\"en\" hreflang=\"en\" lang=\"en\" aria-current=\"false\" href=\"#\">EN</a>\n          <a class=\"lang-button\" data-locale=\"zh\" hreflang=\"zh\" lang=\"zh\" aria-current=\"true\" href=\"#\">中文</a>\n        </div>\n        <a class=\"icon-link\" href=\"https://github.com/taffish\" aria-label=\"TAFFISH 的 GitHub 主页\" target=\"_blank\" rel=\"noopener noreferrer\">\n          <img src=\"../../../../../../assets/official/github.webp\" alt=\"\" width=\"24\" height=\"24\">\n        </a>\n      </div>\n    </header>"})[doc.documentElement.lang.startsWith("zh")?"zh":"en"];for(const a of temp.content.querySelectorAll("a[data-locale]"))a.setAttribute("href",doc.querySelector("link[hreflang^="+a.dataset.locale+"]").getAttribute("href"));n.replaceWith(temp.content);};window.lensHeader(document);
(() => {
const header = document.querySelector(".site-header");
function initNavigation() {
  const toggle = document.querySelector(".nav-toggle");
  const navigation = document.getElementById("primary-navigation");
  if (!header || !toggle || !navigation) return;
  const mobile = window.matchMedia("(max-width: 1040px)");
  const close = (restoreFocus = false) => {
    header.dataset.navOpen = "false";
    toggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) toggle.focus();
  };
  header.dataset.navigationReady = "true";
  toggle.hidden = false;
  close();
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    header.dataset.navOpen = String(open);
    toggle.setAttribute("aria-expanded", String(open));
    if (open) navigation.querySelector("a")?.focus();
  });
  navigation.addEventListener("click", (event) => {
    if (event.target.closest("a") && mobile.matches) close(true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") close(true);
  });
  document.addEventListener("click", (event) => {
    if (!header.contains(event.target)) close(navigation.contains(document.activeElement));
  });
  header.addEventListener("focusout", (event) => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) close();
  });
  mobile.addEventListener("change", () => {
    const focused = document.activeElement;
    close(mobile.matches && navigation.contains(focused));
    if (!mobile.matches && focused === toggle) navigation.querySelector("a")?.focus();
  });
  window.addEventListener("taffish-language-change", () => close());
}

function setHeaderElevation() {
  if (!header) return;
  header.dataset.elevated = String(window.scrollY > 8);
}

window.addEventListener("scroll", setHeaderElevation, { passive: true });
setHeaderElevation();

initNavigation();
})();
