"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Exercise the real registry with an in-memory index, without booting its DOM or network.
const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
assert.match(source, /\nboot\(\);\s*$/);
const app = vm.runInNewContext(source.replace(/\nboot\(\);\s*$/, `
  ({ assignIndex, state, ensureSelection, buildInstallChain, buildPackageHref });
`), {
  window: { location: { search: "" } }, URLSearchParams, URL,
  localStorage: { getItem: () => null }, document: { getElementById: () => null, querySelector: () => null }
});
const rc = "2.0-rc.1-r1", stable = "1.0-r1";
const versions = { [rc]: { kind: "flow", command: { name: "preview" } }, [stable]: {} };
app.assignIndex({ packages: {
  preview: { latest: null, versions },
  legacy: { versions }, dangling: { latest: "missing", versions },
  stable: { latest: stable, versions }, empty: { latest: null, versions: {} },
  renamed: { latest: rc, versions: {
    [rc]: { command: { name: "new-name" } }, [stable]: { command: { name: "old-name" } }
  } }
}, commands: {
  "old-name": { package: "renamed", version: stable }, "new-name": { package: "renamed", version: null }
} });
const pkg = name => app.state.packageMap.get(name);
for (const name of ["preview", "legacy", "dangling", "empty"]) {
  assert.ok(!pkg(name).latest, name + " must not get a fabricated latest");
  assert.equal(pkg(name).latestRecord, null);
}
assert.equal(pkg("preview").kind, "flow", "browse-only metadata is not lost");
assert.equal(pkg("stable").latest, stable, "an explicitly lower recommendation wins");
for (const [name, expected] of [["preview", rc], ["stable", stable], ["empty", null]]) {
  app.ensureSelection([pkg(name)]);
  assert.equal(app.state.selectedVersion, expected);
}
app.state.selectedPackage = "preview";
app.state.selectedVersion = stable;
app.ensureSelection([pkg("preview")]);
assert.equal(app.state.selectedVersion, stable, "an explicit browsed version must survive refresh");
assert.match(app.buildPackageHref("preview", stable), /ver=1.0-r1/);
assert.equal(app.buildPackageHref("preview"), "?pkg=preview", "don't link an inferred default");
assert.equal(app.buildPackageHref("old-name"), "?pkg=renamed&ver=1.0-r1");
assert.equal(app.buildPackageHref("new-name"), "?pkg=renamed", "don't borrow a different target's default");

function chain(dependencies) {
  return Array.from(app.buildInstallChain(pkg("preview"), { versionId: rc, dependencies }));
}
for (const alias of [[], ["*"], ["latest"]]) {
  assert.deepEqual(chain([{ name: "preview", versions: alias }]), [],
    "an unresolvable unpinned dependency must not yield a copyable partial chain");
}
assert.deepEqual(chain([{ name: "preview", versions: [rc] }, { name: "stable", versions: ["*"] }]),
  ["taf install preview " + rc, "taf install stable", "taf install preview " + rc]);
assert.deepEqual(chain([]), ["taf install preview " + rc]);
assert.deepEqual(chain([{ name: "old-name", versions: [] }]), ["taf install old-name", "taf install preview " + rc]);
assert.deepEqual(chain([{ name: "new-name", versions: [] }]), []);
assert.deepEqual(chain([{ name: "unknown", versions: ["*"] }]), []);
console.log("default-selection and pinned dependency contracts passed");
