const $ = id => document.getElementById(id);

const fields = [
  "opening",
  "previousCorrection",
  "printedIncome",
  "printedExpense",
  "printedClosing",
  "printedOpening",
  "notes"
];

const rowFields = [
  "date",
  "description",
  "receipt",
  "income",
  "expense",
  "balance"
];

let books = [];
let currentBook = null;
let currentMonth = null;
let saving = false;
const pendingSaves = new Map();
let loaded = false;
let saveVersion = 0;

// 학기별 월 목록
const MONTHS = {
  "1학기": ["03", "04", "05", "06", "07", "08"],
  "2학기": ["09", "10", "11", "12", "01", "02"]
};

// 삭제한 거래 (새로고침하면 비워집니다.)
const deleted = [];

// 지금 보는 달에서 가장 최근에 삭제한 거래의 위치
function lastDeleted() {
  const month = activeMonth();
  return deleted.findLastIndex(item => item.month === month);
}

const savedBooks = new Set();

// 저장된 장부를 최신 학기부터 묶어서 보여줍니다.
function renderBookList() {
  const box = $("bookList");
  box.replaceChildren();

  const groups = new Map();
  [...savedBooks]
    .filter(b => MONTHS[b.semester])
    .sort((x, y) => y.year - x.year ||
      y.semester.localeCompare(x.semester) ||
      x.department.localeCompare(y.department, "ko"))
    .forEach(b => {
      const title = `${b.year}년 ${b.semester}`;
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(b);
    });

  groups.forEach((list, title) => {
    const heading = document.createElement("h3");
    heading.textContent = title;
    const row = document.createElement("div");
    row.className = "panel";

    list.forEach(b => {
      const button = document.createElement("button");
      button.textContent = b.department;
      button.onclick = () => {
        $("department").value = b.department;
        $("year").value = b.year;
        $("semester").value = b.semester;
        openBook();
      };
      row.appendChild(button);
    });

    box.appendChild(heading);
    box.appendChild(row);
  });
}

function emptyRow() {
  return {
    date: "",
    description: "",
    receipt: "",
    income: "",
    expense: "",
    balance: ""
  };
}

function pageLabel(month, page) {
  return `${Number(month)}월${page > 1 ? `-${page - 1}` : ""}`;
}

function pageCount(month) {
  return Math.max(1, month.pageCount ?? 1, ...month.rows.map(row => row.page ?? 1));
}

// 앞쪽 장부에 추가할 때도 인쇄 순서대로 잔액을 계산합니다.
function insertRowOnPage(month, page) {
  const row = { ...emptyRow(), page };
  const next = month.rows.findIndex(item => (item.page ?? 1) > page);
  if (next < 0) month.rows.push(row);
  else month.rows.splice(next, 0, row);
}

function newMonth() {
  return {
    pageCount: 1,
    opening: "",
    previousCorrection: "",
    printedIncome: "",
    printedExpense: "",
    printedClosing: "",
    printedOpening: "",
    notes: "",
    rows: Array.from({ length: 3 }, emptyRow)
  };
}

// 하이픈 하나는 "없음"입니다.
function blank(value) {
  const text = String(value ?? "").trim();
  return text === "-" ? "" : text;
}

// 이월액과 월 합계의 "-"는 0원입니다.
function zero(value) {
  return String(value ?? "").trim() === "-" ? "0" : value;
}

// 원 단위 정수만 허용합니다.
function money(value, allowNegative = false) {
  const text = blank(value);

  if (text === "") return null;

  if (!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) {
    throw new Error("금액 형식 오류");
  }

  const number = BigInt(text.replaceAll(",", ""));

  if (!allowNegative && number < 0n) {
    throw new Error("음수 금액 확인");
  }

  return number;
}

// 정수 금액에만 천 단위 쉼표를 넣습니다.
function comma(value) {
  const digits = String(value).replaceAll(",", "");
  return /^-?\d+$/.test(digits)
    ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    : value;
}

// 금액과 년도에서 허용하지 않는 문자를 입력 즉시 제거합니다.
document.addEventListener("input", event => {
  const input = event.target;
  const isYear = input.id === "year";
  if (!isYear && !input.classList.contains("money")) return;

  const original = input.value;
  const start = input.selectionStart ?? original.length;
  const clean = value => {
    if (isYear) return value.replace(/[^0-9]/g, "").slice(0, 4);
    const digits = value.replace(/[^0-9]/g, "");
    return (value.startsWith("-") ? "-" : "") + digits;
  };
  const cleaned = clean(original);
  // 쉼표는 다음 입력 처리에서 다시 넣습니다.
  if (cleaned !== original) {
    const position = clean(original.slice(0, start)).length;
    input.value = cleaned;
    input.setSelectionRange(position, position);
  }
}, true);

// 각 칸의 저장 처리보다 먼저 실행되며 커서 위치를 유지합니다.
document.addEventListener("input", event => {
  const input = event.target;
  if (!input.classList.contains("money")) return;

  let left = input.value.slice(0, input.selectionStart)
    .replaceAll(",", "").length;
  const text = comma(input.value);
  if (text === input.value) return;

  input.value = text;
  let position = 0;
  while (left > 0 && position < text.length) {
    if (text[position++] !== ",") left--;
  }
  input.setSelectionRange(position, position);
}, true);

function fmt(value) {
  return value.toLocaleString("ko-KR");
}

function activeMonth() {
  return currentBook?.months[currentMonth] ?? null;
}

async function initialize() {
  const today = new Date();

  const m = today.getMonth() + 1;

  // 1·2월은 전년도 2학기입니다.
  $("year").value = today.getFullYear() - (m <= 2 ? 1 : 0);
  $("semester").value = m >= 3 && m <= 8 ? "1학기" : "2학기";
  $("auditRound").value =
    [3, 4, 5, 9, 10, 11].includes(today.getMonth() + 1) ? "1차" : "2차";

  try {
    const response = await fetch("/api/books");

    if (!response.ok) {
      throw new Error("기존 장부 불러오기 실패");
    }

    books = await response.json();
    loaded = true;
    books.forEach(book => savedBooks.add(book));
    renderBookList();

    $("saveStatus").textContent =
      `기존 장부 ${books.length}개를 불러왔습니다.`;

  } catch (error) {
    $("saveStatus").textContent = error.message;
    $("saveStatus").className = "bad";
  }
}

function openBook() {
  if (!loaded) {
    alert("기존 장부를 먼저 불러와야 합니다.");
    return;
  }

  const department = $("department").value.trim();
  const year = $("year").value.trim();
  const semester = $("semester").value;

  if (!/^[\w가-힣 ]{1,50}$/.test(department)) {
    alert("학과명은 글자, 숫자, 공백으로 입력하세요.");
    return;
  }

  if (!/^\d{4}$/.test(year) || Number(year) < 1900) {
    alert("년도를 1900~9999 사이의 네 자리 숫자로 입력하세요.");
    return;
  }

  currentBook = books.find(book =>
    book.department.toLowerCase() === department.toLowerCase() &&
    String(book.year) === year &&
    book.semester === semester
  );

  if (!currentBook) {
    currentBook = {
      department,
      year,
      semester,
      months: {}
    };

    books.push(currentBook);
  }

  $("editor").hidden = false;
  $("bookTitle").textContent =
    `${department} · ${year}년 · ${semester}`;

  fillMonths();
  loadMonth(); // 입력이 있을 때만 저장합니다.
}

function fillMonths() {
  const months = MONTHS[currentBook.semester];
  const now = String(new Date().getMonth() + 1).padStart(2, "0");

  $("month").replaceChildren();
  months.forEach(key => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = `${Number(key)}월`;
    $("month").appendChild(option);
  });
  $("month").value = months.includes(now) ? now : months[0];
}

function loadMonth() {
  if (!currentBook) return;

  currentMonth = $("month").value;

  if (!currentBook.months[currentMonth]) {
    currentBook.months[currentMonth] = newMonth();
  }

  const book = activeMonth();
  $("page").replaceChildren();

  fields.forEach(id => {
    $(id).value = id === "notes"
      ? book[id] ?? ""
      : comma(book[id] ?? "");
  });

  renderRows();
  calculate();
}

function saveBook() {
  if (!currentBook) return;

  const version = ++saveVersion;
  pendingSaves.set(currentBook, version);
  $("saveStatus").textContent = "저장 중...";
  $("saveStatus").className = "";
  drainSaves();
}

// Keep one request in flight. Repeated edits to a waiting book replace its
// pending save with the latest state, while other books remain queued.
async function drainSaves() {
  if (saving) return;
  saving = true;

  try {
    while (pendingSaves.size) {
      const [book, version] = pendingSaves.entries().next().value;
      pendingSaves.delete(book);

      try {
        const snapshot = JSON.stringify({ ...book, version: book.version ?? 0 });
        const response = await fetch("/api/book", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: snapshot
        });
        const result = await response.json();

        if (!response.ok || !result.ok) {
          throw new Error(result.error || "저장 실패");
        }

        book.version = result.version;
        if (!savedBooks.has(book)) {
          savedBooks.add(book);
          renderBookList();
        }

        if (version === saveVersion) {
          $("saveStatus").textContent =
            `저장 완료 · records/${result.filename}`;
          $("saveStatus").className = "good";
        }
      } catch (error) {
        if (version === saveVersion) {
          $("saveStatus").textContent = `저장 실패 · ${error.message}`;
          $("saveStatus").className = "bad";
        }
      }
    }
  } finally {
    saving = false;
  }
}

function renderRows() {
  const book = activeMonth();
  const tbody = $("rows");

  tbody.replaceChildren();
  $("undoDelete").disabled = lastDeleted() < 0;

  if (!book) return;

  const selectedPage = Number($("page").value) || 1;
  const count = pageCount(book);
  $("page").replaceChildren();
  for (let page = 1; page <= count; page++) {
    const option = document.createElement("option");
    option.value = page;
    option.textContent = pageLabel(currentMonth, page);
    $("page").appendChild(option);
  }
  $("page").value = Math.min(selectedPage, count);

  book.rows.forEach((row, index) => {
    const tr = document.createElement("tr");
    const pageCell = document.createElement("td");
    pageCell.textContent = pageLabel(currentMonth, row.page ?? 1);
    tr.appendChild(pageCell);

    rowFields.forEach(field => {
      const td = document.createElement("td");
      const input = document.createElement("input");

      input.value = ["income", "expense", "balance"].includes(field)
        ? comma(row[field] ?? "")
        : row[field] ?? "";

      if (["income", "expense", "balance"].includes(field)) {
        input.className = "money";
        input.inputMode = "numeric";
      }

      input.addEventListener("input", () => {
        row[field] = input.value;
        calculate();
        saveBook();
      });

      td.appendChild(input);
      tr.appendChild(td);
    });

    const balance = document.createElement("td");
    balance.className = "calculated";
    tr.appendChild(balance);

    const status = document.createElement("td");
    status.className = "status";
    tr.appendChild(status);

    const warning = document.createElement("td");
    warning.className = "warning bad";
    tr.appendChild(warning);

    const td = document.createElement("td");
    const button = document.createElement("button");

    button.textContent = "삭제";

    button.onclick = () => {
      const [removed] = book.rows.splice(index, 1);
      deleted.push({ month: book, index, row: removed });
      renderRows();
      calculate();
      saveBook();
    };

    td.appendChild(button);
    tr.appendChild(td);
    tbody.appendChild(tr);
  });
}

// 2학기의 1·2월은 다음 해로 봅니다.
function calendarYear(book, month) {
  const next = book.semester === "2학기" && Number(month) <= 2;
  return Number(book.year) + (next ? 1 : 0);
}

function hasData(month) {
  return month.opening.trim() !== "" || month.rows.some(row =>
    rowFields.some(f => blank(row[f]) !== ""));
}

function closingOf(month) {
  const opening = money(zero(month.opening), true);
  if (opening === null) throw new Error("전월이월액 미입력");
  const { income, expense } = monthlyTotals(month.rows);
  return opening + income - expense;
}

function previousReference() {
  let year = calendarYear(currentBook, currentMonth);
  let month = Number(currentMonth) - 1;
  if (month === 0) { month = 12; year--; }
  const key = String(month).padStart(2, "0");

  const found = books.filter(b =>
    MONTHS[b.semester] &&
    b.department.toLowerCase() === currentBook.department.toLowerCase() &&
    b.months[key] && (hasData(b.months[key]) ||
      String(b.months[key].printedClosing ?? "").trim() !== "") &&
    calendarYear(b, key) === year);

  if (!found.length) return { name: `${month}월`, missing: true };

  const b = found[0];
  const name = `${b.year}년 ${b.semester} ${month}월`;

  try {
    // 전월의 월말 잔액을 우선 사용하고, 비어 있으면 계산 잔액을 사용합니다.
    const closing = money(zero(b.months[key].printedClosing), true);
    const basis = closing === null ? "계산 잔액" : "월말 잔액";
    return { name, basis, value: closing ?? closingOf(b.months[key]) };
  } catch {
    return { name, error: true };
  }
}

function carryOverCheck(opening) {
  const reference = previousReference();
  const correction = activeMonth().previousCorrection;
  try {
    const corrected = money(zero(correction), true);
    if (corrected === null && reference.missing)
      return [`전월(${reference.name}) 장부가 없어 이월 미대조`, ""];
    if (corrected === null && reference.error)
      return [`${reference.name} 입력 오류로 이월을 대조할 수 없음`, "bad"];
    const basis = corrected === null ? reference.basis : "수정값";
    const diff = opening - (corrected ?? reference.value);
    return diff === 0n
      ? [`전월 ${basis}과 일치 (${reference.name})`, "good"]
      : [`전월 ${basis}과 불일치 (${reference.name}) · 차이 ${fmt(diff)}원`, "bad"];
  } catch {
    return ["전월 잔액 수정값 입력 형식 오류", "bad"];
  }
}

// 현재 장부(학기) 안의 영수증 번호 사용 횟수
function receiptCounts() {
  const counts = new Map();
  Object.values(currentBook.months).forEach(month => {
    month.rows.forEach(row => {
      const key = blank(row.receipt).toUpperCase();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
  });
  return counts;
}

// 허용: 5, 3/5, 3-5, 3.5, 2026-03-05, 3월 5일
function dateProblem(value) {
  const text = String(value ?? "").trim();
  if (text === "-") return "";
  if (!text) return "일자 없음";

  const match = text.match(
    /^(?:(?:(\d{4})[-./])?(\d{1,2})(?:[-./]|월\s*))?(\d{1,2})일?$/);
  if (!match) return "일자 형식 확인";

  const year = calendarYear(currentBook, currentMonth);
  const month = Number(currentMonth);
  const day = Number(match[3]);

  if ((match[1] && Number(match[1]) !== year) ||
      (match[2] && Number(match[2]) !== month)) return "대상 월과 다른 일자";

  if (day < 1 || day > new Date(year, month, 0).getDate()) {
    return "없는 날짜";
  }
  return "";
}

// 선택한 월의 모든 장부 쪽에서 해당 금액 열만 합산합니다.
function sumAmountColumn(rows, field) {
  return rows.reduce((total, row) => total + (money(row[field]) ?? 0n), 0n);
}

function monthlyTotals(rows) {
  return {
    income: sumAmountColumn(rows, "income"),
    expense: sumAmountColumn(rows, "expense")
  };
}

function amountComparisonText(name, printed, calculated, allowNegative = false) {
  if (calculated === null) return { text: `${name} 장부 금액 확인`, className: "bad" };
  try {
    const value = money(zero(printed), allowNegative);
    if (value === null) {
      return { text: `${name} 미대조 · 장부 ${fmt(calculated)}원 · 인쇄 금액 입력 필요`, className: "" };
    }
    const diff = calculated - value;
    return {
      text: `${name} ${diff === 0n ? "일치" : "불일치"} · 장부 ${fmt(calculated)}원 · 인쇄 ${fmt(value)}원 · 차이 ${fmt(diff)}원`,
      className: diff === 0n ? "good" : "bad"
    };
  } catch {
    return { text: `${name} 입력 형식 오류`, className: "bad" };
  }
}

function appendAmountComparison(name, printed, calculated, allowNegative = false) {
  const result = amountComparisonText(name, printed, calculated, allowNegative);
  const p = document.createElement("p");
  p.textContent = result.text;
  p.className = result.className;
  $("checks").appendChild(p);
}

function showAmountCheck(kind, printed, calculated) {
  const title = kind === "income" ? "Income" : "Expense";
  const total = $(`calculated${title}`);
  const shown = $(`shown${title}`);
  const status = $(`${kind}Status`);
  const difference = $(`${kind}Difference`);
  total.textContent = calculated === null ? "-" : `${fmt(calculated)}원`;
  shown.textContent = "-";
  status.className = "";
  difference.textContent = "-";
  try {
    const value = money(zero(printed));
    if (value !== null) shown.textContent = `${fmt(value)}원`;
    if (calculated === null) {
      status.textContent = "장부 입력 확인";
      status.className = "bad";
      return;
    }
    if (value === null) {
      status.textContent = "인쇄 금액 입력 필요";
    } else {
      const diff = calculated - value;
      status.textContent = diff === 0n ? "일치" : "불일치";
      status.className = diff === 0n ? "good" : "bad";
      difference.textContent = `${fmt(diff)}원`;
    }
  } catch {
    status.textContent = "인쇄 금액 형식 오류";
    status.className = "bad";
  }
}

function calculate() {
  const book = activeMonth();

  if (!book) return;

  const reference = previousReference();
  $("previousBalance").value = reference.value === undefined
    ? "" : fmt(reference.value);
  $("previousSource").textContent = reference.missing
    ? "전월 장부가 없어 참조값이 없습니다."
    : reference.error
      ? `${reference.name} 잔액을 읽을 수 없습니다. 수정값을 입력할 수 있습니다.`
      : `참조 장부 · ${reference.name} · ${reference.basis}`;

  $("formula").textContent = "";
  $("totals").textContent = "";
  $("checks").replaceChildren();
  $("amountError").textContent = "";
  $("carryWarning").textContent = "";
  ["opening", "printedOpening"].forEach(id =>
    $(id).classList.remove("mismatch"));

  const trs = [...$("rows").children];

  trs.forEach(tr => {
    tr.classList.remove("mismatch");
    tr.querySelector(".calculated").textContent = "";
    tr.querySelector(".status").textContent = "";
    tr.querySelector(".status").className = "status";
  });

  // 금액 오류가 있어도 일자·영수증 경고는 표시합니다.
  const notes = book.rows.map(row => {
    if (!rowFields.some(f => blank(row[f]) !== "")) return "";
    const list = [dateProblem(row.date)];
    const key = blank(row.receipt).toUpperCase();
    if (key && receiptCounts().get(key) > 1) list.push("영수증 번호 중복");
    return list.filter(Boolean).join(", ");
  });

  trs.forEach((tr, i) => {
    const cell = tr.querySelector(".warning");
    cell.textContent = notes[i];
  });

  const amountErrors = [];
  for (const [kind, printed, label] of [
    ["income", book.printedIncome, "수입"],
    ["expense", book.printedExpense, "지출"]
  ]) {
    let calculated = null;
    try {
      calculated = sumAmountColumn(book.rows, kind);
    } catch (error) {
      amountErrors.push(`${label} · ${error.message}`);
    }
    showAmountCheck(kind, printed, calculated);
    appendAmountComparison(`월 ${label}액`, printed, calculated);
  }
  $("amountError").textContent = amountErrors.join(" / ");

  try {
    const opening = money(zero(book.opening), true);

    if (opening === null) {
      $("formula").textContent = "전월이월액을 입력하세요.";
      return;
    }

    let income = 0n;
    let expense = 0n;
    let balance = opening;
    let invalid = false;
    let checked = 0;
    let mismatches = 0;
    const warnings = notes.filter(Boolean).length;

    book.rows.forEach((row, index) => {
      const tr = trs[index];
      const status = tr.querySelector(".status");

      if (!rowFields.some(field =>
        blank(row[field]) !== ""
      )) return;

      try {
        const received = money(row.income);
        const paid = money(row.expense);
        const printed = money(row.balance, true);

        if (received === null && paid === null) {
          throw new Error("수입 또는 지출 입력");
        }

        if ((received ?? 0n) > 0n && (paid ?? 0n) > 0n) {
          throw new Error("수입·지출 확인");
        }

        if (invalid) {
          status.textContent = "앞선 행 확인";
          return;
        }

        income += received ?? 0n;
        expense += paid ?? 0n;
        balance += (received ?? 0n) - (paid ?? 0n);

        tr.querySelector(".calculated").textContent =
          fmt(balance);

        if (printed === null) {
          status.textContent = "미대조";
          return;
        }

        checked++;

        const difference = balance - printed;

        if (difference === 0n) {
          status.textContent = "일치";
          status.classList.add("good");
        } else {
          mismatches++;
          status.textContent = `차이 ${fmt(difference)}원`;
          status.classList.add("bad");
          tr.classList.add("mismatch");
        }

      } catch (error) {
        invalid = true;
        status.textContent = error.message;
        status.classList.add("bad");
        tr.classList.add("mismatch");
      }
    });

    if (invalid) {
      $("formula").textContent =
        "입력 오류를 수정한 후 월말 검산을 확인하세요.";
      return;
    }

    $("formula").textContent =
      `${fmt(opening)} + ${fmt(income)} − ` +
      `${fmt(expense)} = ${fmt(balance)}원`;

    $("totals").textContent =
      `월 수입 ${fmt(income)}원 · ` +
      `월 지출 ${fmt(expense)}원 · ` +
      `잔액 ${fmt(balance)}원`;

    appendAmountComparison("월말 잔액", book.printedClosing, balance, true);

    const p = document.createElement("p");

    const carried = [
      ["전월이월액", book.opening],
      ["인쇄된 전월 이월액", book.printedOpening]
    ].map(([name, input]) => {
      const p = document.createElement("p");
      let result;

      try {
        const value = money(zero(input), true);
        result = value === null ? ["미대조", ""] : carryOverCheck(value);
      } catch {
        result = ["입력 형식 오류", "bad"];
      }

      p.textContent = `${name}: ${result[0]}`;
      p.className = result[1];
      return p;
    });
    $("checks").prepend(...carried);

    // 불일치는 거래표 위에도 알립니다.
    ["opening", "printedOpening"].forEach((id, i) => {
      if (carried[i].className === "bad") $(id).classList.add("mismatch");
    });
    $("carryWarning").textContent = carried
      .filter(p => p.className === "bad")
      .map(p => p.textContent.replace("⚠ 경고: ", ""))
      .map(text => `⚠ 경고 · ${text}`)
      .join(" / ");

    const w = document.createElement("p");
    w.textContent = `일자·영수증 경고 ${warnings}건`;
    w.className = warnings ? "bad" : "";
    $("checks").appendChild(w);

    p.textContent =
      `거래 잔액 대조 ${checked}건 · 불일치 ${mismatches}건`;

    p.className = mismatches ? "bad" : "";
    $("checks").appendChild(p);

  } catch (error) {
    $("formula").textContent = error.message;
  }
}

fields.forEach(id => {
  $(id).addEventListener("input", () => {
    const book = activeMonth();

    if (!book) return;

    book[id] = $(id).value;

    calculate();
    saveBook();
  });
});

$("openBook").onclick = openBook;
$("month").onchange = loadMonth;
$("saveBook").onclick = saveBook;

// 현재 학기의 검산 결과를 받는 사람이 바로 열 수 있는 HTML로 만듭니다.
function buildReport() {
  const report = document.implementation.createHTMLDocument("검산 결과");
  const round = $("auditRound").value;
  const add = (parent, tag, text = "") => {
    const node = report.createElement(tag);
    node.textContent = text;
    parent.appendChild(node);
    return node;
  };

  const meta = report.createElement("meta");
  meta.setAttribute("charset", "UTF-8");
  report.head.prepend(meta);
  add(report.head, "style",
    "body{font-family:sans-serif;margin:24px}" +
    "table{border-collapse:collapse;width:100%}" +
    "th,td{border:1px solid #999;padding:5px;text-align:center}" +
    ".bad{color:#b42318}p.bad::before{content:'⚠ 경고: '}.good{color:#08783c}p.memo{white-space:pre-wrap}");

  add(report.body, "h1", `${$("bookTitle").textContent} ${round} 검산 결과`);
  add(report.body, "p", `작성 ${new Date().toLocaleString("ko-KR")}`);

  const selected = currentMonth;

  for (const key of MONTHS[currentBook.semester]) {
    const month = currentBook.months[key];
    if (!month || !(hasData(month) || (month.notes ?? "").trim())) continue;

    // 화면과 같은 검산 로직을 그대로 사용합니다.
    currentMonth = key;
    renderRows();
    calculate();

    add(report.body, "h2", `${Number(key)}월`);
    add(report.body, "p", `전월이월액 ${comma(month.opening) || "-"}`);
    add(report.body, "p",
      `${$("previousSource").textContent} · 참조값 ` +
      `${$("previousBalance").value || "없음"} · 수정값 ` +
      `${comma(month.previousCorrection ?? "") || "없음"}`);

    const table = add(report.body, "table");
    const head = add(table, "tr");
    ["장부 쪽", "일자", "내역", "영수증 번호", "수입", "지출", "장부 잔액",
      "계산 잔액", "검산", "경고"].forEach(t => add(head, "th", t));

    month.rows.forEach((row, i) => {
      if (!rowFields.some(f => blank(row[f]) !== "")) return;
      const tr = add(table, "tr");
      add(tr, "td", pageLabel(key, row.page ?? 1));
      rowFields.forEach(f => add(tr, "td",
        ["income", "expense", "balance"].includes(f)
          ? comma(row[f]) : row[f]));
      [".calculated", ".status", ".warning"].forEach(selector => {
        const source = $("rows").children[i].querySelector(selector);
        add(tr, "td", source.textContent).className = source.className;
      });
    });

    add(report.body, "p", $("formula").textContent);
    add(report.body, "p",
      `인쇄된 값: 전월 이월 ${comma(month.printedOpening ?? "") || "-"}, ` +
      `수입 ${comma(month.printedIncome) || "-"}, ` +
      `지출 ${comma(month.printedExpense) || "-"}, ` +
      `월말 잔액 ${comma(month.printedClosing) || "-"}`);
    for (const [kind, title, label, printed] of [
      ["income", "Income", "월 수입액", month.printedIncome],
      ["expense", "Expense", "월 지출액", month.printedExpense]
    ]) {
      const status = $(`${kind}Status`);
      add(report.body, "p",
        `${label} · 장부 합계 ${$(`calculated${title}`).textContent} · ` +
        `인쇄 금액 ${comma(printed ?? "") || "미입력"} · ` +
        `${status.textContent} · 차액 ${$(`${kind}Difference`).textContent}`
      ).className = status.className;
    }
    if ($("amountError").textContent) add(report.body, "p", $("amountError").textContent).className = "bad";
    [...$("checks").children].forEach(p =>
      add(report.body, "p", p.textContent).className = p.className);

    add(report.body, "h3", "특이사항");
    add(report.body, "p", month.notes || "없음").className = "memo";
  }

  currentMonth = selected;
  renderRows();
  calculate();

  return "<!DOCTYPE html>\n" + report.documentElement.outerHTML;
}

$("exportReport").onclick = () => {
  if (!currentBook) return;

  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([buildReport()], { type: "text/html;charset=utf-8" }));
  link.download = `${currentBook.department}-${currentBook.year}-` +
    `${currentBook.semester}-${$("auditRound").value}-검산결과.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

$("undoDelete").onclick = () => {
  const found = lastDeleted();
  if (found < 0) return;

  const [{ month, index, row }] = deleted.splice(found, 1);
  month.rows.splice(index, 0, row);

  renderRows();
  calculate();
  saveBook();
};

$("addRow").onclick = () => {
  const book = activeMonth();

  if (!book) return;

  insertRowOnPage(book, Number($("page").value) || 1);

  renderRows();
  calculate();
  saveBook();
};

$("addPage").onclick = () => {
  const book = activeMonth();
  if (!book) return;

  const page = pageCount(book) + 1;
  book.pageCount = page;
  for (let i = 0; i < 3; i++) insertRowOnPage(book, page);
  renderRows();
  $("page").value = page;
  calculate();
  saveBook();
};

initialize();
