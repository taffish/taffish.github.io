"use strict";

// Optional real-browser check. Every request is fulfilled locally or blocked.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const rc = "2.0-rc.1-r1", stable = "1.0-r1";
const fixture = { packages: {
  preview: { latest: null, versions: { [rc]: {}, [stable]: {} } },
  recommended: { latest: stable, versions: { [rc]: {}, [stable]: {} } },
  consumer: { latest: stable, versions: { [stable]: { dependencies: { preview: "*" } } } }
} };

async function check(browser, width, lang) {
  const context = await browser.newContext({ viewport: { width, height: 850 } });
  try {
    // Exercise actual button handlers without touching the operator's system clipboard.
    await context.addInitScript(() => {
      let copied = "";
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async value => { copied = value; }, readText: async () => copied
      } });
    });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/index/index.json")) return route.fulfill({ json: fixture });
      const files = { "/": ["index.html", "text/html"], "/app.js": ["app.js", "application/javascript"],
        "/styles.css": ["styles.css", "text/css"] };
      const file = url.origin === "https://hub.test" && files[url.pathname];
      if (!file) return route.abort();
      return route.fulfill({ contentType: file[1], body: fs.readFileSync(path.join(root, file[0])) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("https://hub.test/?pkg=preview&lang=" + lang);
    await page.waitForFunction(() => document.querySelector("#detailName").textContent === "preview");
    const el = id => page.locator("#" + id);
    const row = name => page.locator("#packagesTable .item").filter({
      has: page.locator(".cell-package", { hasText: new RegExp("^" + name + "$") })
    });
    const noDefault = () => (lang === "en" ? /no default/i : /无默认/);
    const readClipboard = () => page.evaluate(() => navigator.clipboard.readText());
    async function copy(id, expected) {
      await page.evaluate(() => navigator.clipboard.writeText("__unchanged__"));
      await el(id).click();
      await page.waitForFunction(async expected => await navigator.clipboard.readText() === expected, expected);
      assert.equal(await readClipboard(), expected);
    }
    assert.match(await row("preview").locator(".cell-latest").innerText(), noDefault());
    assert.match(await el("detailLatest").innerText(), noDefault());
    assert.ok(await el("copyLatest").isDisabled());
    await el("copyLatest").evaluate(button => button.dispatchEvent(new MouseEvent("click")));
    assert.equal(await readClipboard(), "", "even a synthetic event must not copy an unavailable default");
    assert.ok(!(await el("installLatest").innerText()).includes("taf install"));
    assert.ok(!(await el("versionsTable").locator(".header").innerText()).match(/latest|最新/i));
    await copy("copyVersion", "taf install preview " + rc);
    await copy("copyChain", "taf install preview " + rc);
    await el("versionsTable").locator(".item").filter({ hasText: stable }).click();
    assert.equal(new URL(page.url()).searchParams.get("ver"), stable);
    await copy("copyVersion", "taf install preview " + stable);
    await el(lang === "en" ? "langZh" : "langEn").click();
    assert.match(await el("detailLatest").innerText(), lang === "en" ? /无默认/ : /no default/i);
    await copy("copyVersion", "taf install preview " + stable);
    await row("recommended").click();
    assert.equal(await el("copyLatest").isEnabled(), true);
    assert.ok((await el("detailLatest").innerText()).includes(stable));
    await copy("copyLatest", "taf install recommended");
    await copy("copyVersion", "taf install recommended " + stable);
    await row("consumer").click();
    assert.ok(await el("copyChain").isDisabled());
    await el("copyChain").evaluate(button => button.dispatchEvent(new MouseEvent("click")));
    assert.equal(await readClipboard(), "taf install recommended " + stable);
    assert.ok(!(await el("installChain").innerText()).includes("taf install"));
    await row("preview").click();
    assert.ok(await el("copyLatest").isDisabled());
    await copy("copyChain", "taf install preview " + rc);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_PATH });
  try {
    await check(browser, 1100, "en");
    await check(browser, 390, "zh");
  } finally {
    await browser.close();
  }
  console.log("browser default-selection: desktop/mobile, EN/ZH, selection, package and chain clipboard passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
