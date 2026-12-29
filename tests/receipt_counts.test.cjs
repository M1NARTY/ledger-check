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

test("receipt counts include all months and normalize case and whitespace", () => {
  context.fixture = { months: {
    "03": { rows: [{ receipt: " AbC " }, { receipt: "-" }] },
    "04": { rows: [{ receipt: "abc" }, { receipt: "DEF" }, {}] }
  }};
  vm.runInContext("currentBook = fixture", context);
  const counts = vm.runInContext("receiptCounts()", context);
  assert.equal(counts.get("ABC"), 2);
  assert.equal(counts.get("DEF"), 1);
  assert.equal(counts.size, 2);
});
