const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function setup() {
  const elements = new Map();
  const requests = [];
  const context = vm.createContext({
    document: {
      addEventListener() {},
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { addEventListener() {} });
        return elements.get(id);
      }
    },
    fetch(url, options) {
      if (!options) return new Promise(() => {});
      return new Promise(resolve => requests.push({
        body: JSON.parse(options.body),
        finish(version) {
          resolve({ ok: true, json: async () => ({ ok: true, version, filename: "book" }) });
        }
      }));
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), context);
  const run = code => vm.runInContext(code, context);
  run('currentBook = { months: {}, value: 1 }; savedBooks.add(currentBook)');
  return { run, requests, elements };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test("coalesces waiting edits and uses the preceding save version", async () => {
  const { run, requests } = setup();
  run("saveBook(); currentBook.value = 2; saveBook(); currentBook.value = 3; saveBook()");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.value, 1);
  requests[0].finish(1);
  await settle();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.value, 3);
  assert.equal(requests[1].body.version, 1);
  requests[1].finish(2);
  await settle();
  assert.equal(run("currentBook.version"), 2);
});

test("keeps saves for different books when switching", async () => {
  const { run, requests } = setup();
  run('firstBook = currentBook; saveBook(); currentBook = { value: 10 }; savedBooks.add(currentBook); saveBook(); firstBook.value = 4; currentBook = firstBook; saveBook()');
  requests[0].finish(1);
  await settle();
  assert.equal(requests[1].body.value, 10);
  requests[1].finish(1);
  await settle();
  assert.equal(requests[2].body.value, 4);
  assert.equal(requests[2].body.version, 1);
  requests[2].finish(2);
  await settle();
  assert.equal(run("firstBook.version"), 2);
});
