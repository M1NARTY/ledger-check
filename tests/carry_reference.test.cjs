const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const context = vm.createContext({
  document: {
    addEventListener() {},
    getElementById() { return { addEventListener() {} }; }
  },
  fetch: () => new Promise(() => {})
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), context);

test("carry checks use the supplied reference and honor corrections", () => {
  vm.runInContext('currentBook = { months: { "03": {} } }; currentMonth = "03"', context);
  const run = code => vm.runInContext(code, context);
  assert.equal(run('carryOverCheck(10n, { name: "Feb", basis: "closing", value: 10n })[1]'), "good");
  assert.equal(run('carryOverCheck(11n, { name: "Feb", basis: "closing", value: 10n })[1]'), "bad");
  assert.equal(run('carryOverCheck(10n, { name: "Feb", missing: true })[1]'), "");
  run('currentBook.months["03"].previousCorrection = "10"');
  assert.equal(run('carryOverCheck(10n, { name: "Feb", missing: true })[1]'), "good");
});
