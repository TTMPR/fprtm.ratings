const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const { join } = require("node:path");
const script = readFileSync(join(__dirname, "..", "stadium-nacionales.js"), "utf8");
const html = readFileSync(join(__dirname, "..", "index.html"), "utf8");
function run(now, { seen = false, storageBlocked = false, supportsDialog = true } = {}) {
  let show = 0, close, focused = 0;
  const items = new Map(seen ? [["ttmpr-nacionales-stadium-part1-v1", "1"]] : []);
  const link = { hidden: true, focus: () => focused++ };
  const dialog = { addEventListener: (type, callback) => { if (type === "close") close = callback; } };
  if (supportsDialog) dialog.showModal = () => show++;
  vm.runInNewContext(script, {
    Date: { now: () => Date.parse(now), parse: Date.parse },
    document: { getElementById: (id) => id === "stadium-home-link" ? link : dialog },
    sessionStorage: {
      getItem: (key) => { if (storageBlocked) throw Error("storage unavailable"); return items.get(key); },
      setItem: (key, value) => items.set(key, value),
    }
  });
  return { get show() {return show;}, close, get focused() {return focused;}, link, items };
}
test("modal uses the public tournament URL and leaves Ratings accessible", () => {
  const url = /href="https:\/\/stadiumtt\.com\/tournament\/b3f420cc-2005-44e6-99c2-e52649cdcf35"/g;
  assert.equal((html.match(url) ?? []).length, 2);
  assert.match(html, /<dialog [^>]*aria-labelledby="stadium-title"/);
  assert.match(html, /method="dialog"/);
  assert.match(html, /href="membresia\.html\?type=new"/);
  const initial = run("2026-12-12T01:47:00Z");
  assert.equal(initial.show, 1);
  assert.equal(initial.link.hidden, false);
  initial.close();
  assert.equal(initial.focused, 1);
  assert.equal(initial.items.size, 1);
  assert.equal(run("2026-12-12T01:48:00Z", { seen: true }).show, 0);
});
test("expires at midnight Puerto Rico time after the first weekend", () => {
  assert.equal(run("2026-12-14T03:59:59Z").show, 1);
  const expired = run("2026-12-14T04:00:00Z");
  assert.equal(expired.show, 0);
  assert.equal(expired.link.hidden, true);
});
test("supports storage disabled and older browsers", () => {
  assert.equal(run("2026-12-12T02:00:00Z", { storageBlocked: true }).show, 1);
  const legacy = run("2026-12-12T02:00:00Z", { supportsDialog: false });
  assert.equal(legacy.show, 0);
  assert.equal(legacy.link.hidden, false);
});
