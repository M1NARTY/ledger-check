const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const elements = new Map();
const document = {
  addEventListener() {},
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { addEventListener() {} });
    return elements.get(id);
  }
};
const context = vm.createContext({
  document,
  fetch: () => new Promise(() => {})
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), context);

function totals(rows) {
  context.testRows = rows;
  return vm.runInContext("monthlyTotals(testRows)", context);
}

test("monthly totals include every page and exclude opening and balances", () => {
  const result = totals([
    { page: 1, income: "1,200", expense: "-", balance: "9,000" },
    { page: 2, income: "300", expense: "450" },
    { page: 2, income: "", expense: "50" },
    { description: "메모", balance: "8,800" },
    {}
  ]);
  assert.equal(result.income, 1500n);
  assert.equal(result.expense, 500n);
});

test("invalid amounts are never silently treated as zero", () => {
  assert.throws(() => totals([{ income: "12x", expense: "10" }]), /금액 형식 오류/);
  context.testRows = [{ income: "12x", expense: "10" }];
  assert.equal(vm.runInContext('sumAmountColumn(testRows, "expense")', context), 10n);
});

test("month-end comparisons show totals, printed amounts and signed differences", () => {
  const mismatch = vm.runInContext('amountComparisonText("월 수입액", "900", 1000n)', context);
  assert.match(mismatch.text, /불일치.*1,000원.*900원.*100원/);
  assert.equal(mismatch.className, "bad");
  const match = vm.runInContext('amountComparisonText("월 지출액", "500", 500n)', context);
  assert.match(match.text, /일치.*차이 0원/);
  assert.equal(match.className, "good");
  assert.match(vm.runInContext('amountComparisonText("월 수입액", "", 0n).text', context), /인쇄 금액 입력 필요/);
});
