from datetime import datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json
import os
import re
import shutil
import tempfile
import threading
import webbrowser

from cryptography.fernet import InvalidToken

from crypto_store import unlock

BASE = Path(__file__).resolve().parent
RECORDS = BASE / "records"
RECORDS.mkdir(exist_ok=True)

os.chdir(BASE)

LOCK = threading.Lock()
HOSTS = ("127.0.0.1:8000", "localhost:8000")
FERNET = None  # 시작할 때 잠금을 풉니다.


def load(path):
    return json.loads(FERNET.decrypt(path.read_bytes()))


def record_path(department, year, semester):
    if not isinstance(department, str) or not re.fullmatch(
        r"[\w가-힣 ]{1,50}", department
    ):
        raise ValueError("학과명을 확인하세요.")

    if not re.fullmatch(r"\d{4}", str(year)):
        raise ValueError("년도는 네 자리로 입력하세요.")

    if semester not in ("1학기", "2학기"):
        raise ValueError("학기를 확인하세요.")

    return RECORDS / department / f"{department}-{year}-{semester}-월별장부.json"


# 예전 위치의 장부와 백업을 학과 폴더로 옮깁니다.
def move_to_folders():
    old = [(p, "") for p in RECORDS.glob("*-월별장부.json")]
    old += [(p, "backup") for p in RECORDS.glob("backup/*-월별장부-*.json")]

    for path, sub in old:
        folder = RECORDS / path.name.split("-")[0] / sub
        folder.mkdir(parents=True, exist_ok=True)
        if not (folder / path.name).exists():
            path.rename(folder / path.name)


class Handler(SimpleHTTPRequestHandler):
    def send_json(self, data, status=200):
        content = json.dumps(
            data, ensure_ascii=False
        ).encode("utf-8")

        self.send_response(status)
        self.send_header(
            "Content-Type", "application/json; charset=utf-8"
        )
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.headers.get("Host") not in HOSTS:
            self.send_error(403)
            return

        if self.path == "/api/books":
            try:
                books = []

                for path in sorted(
                    RECORDS.glob("*/*-월별장부.json")
                ):
                    books.append(load(path))

                self.send_json(books)
            except (OSError, ValueError, InvalidToken):
                self.send_json(
                    {"error": "장부 파일을 읽지 못했습니다."},
                    500
                )
            return

        if self.path not in ("/", "/index.html", "/app.js"):
            self.send_error(404)
            return

        super().do_GET()

    def do_POST(self):
        if self.path != "/api/book":
            self.send_error(404)
            return

        if (self.headers.get("Host") not in HOSTS
                or self.headers.get_content_type() != "application/json"):
            self.send_error(403)
            return

        temporary = None

        try:
            length = int(self.headers.get("Content-Length", 0))

            if not 0 < length <= 10_000_000:
                raise ValueError("저장 데이터 크기를 확인하세요.")

            book = json.loads(
                self.rfile.read(length).decode("utf-8")
            )

            path = record_path(
                book["department"],
                book["year"],
                book["semester"]
            )

            if not isinstance(book["months"], dict):
                raise ValueError("월별 장부 형식 오류")

            # 버전 확인과 저장은 한 번에 하나씩 처리합니다.
            with LOCK:
                version = 0
                if path.exists():
                    version = load(path).get("version", 0)

                if book.get("version", 0) != version:
                    self.send_json({"error":
                        "다른 곳에서 먼저 저장했습니다. 입력한 내용을 "
                        "따로 적어 두고 새로고침하세요."}, 409)
                    return

                # 그날 첫 변경 전의 파일을 하루 한 번 백업합니다.
                if path.exists():
                    stamp = datetime.now().strftime("%Y%m%d")
                    backup = path.parent / "backup" / f"{path.stem}-{stamp}.json"
                    backup.parent.mkdir(exist_ok=True)
                    if not backup.exists():
                        shutil.copy2(path, backup)

                book["version"] = version + 1
                path.parent.mkdir(exist_ok=True)

                with tempfile.NamedTemporaryFile(
                    mode="wb", dir=RECORDS, delete=False
                ) as file:
                    temporary = Path(file.name)
                    file.write(FERNET.encrypt(json.dumps(
                        book, ensure_ascii=False).encode("utf-8")))

                temporary.replace(path)

            self.send_json({
                "ok": True,
                "filename": path.name,
                "version": version + 1
            })

        except (ValueError, KeyError, TypeError, OSError,
                InvalidToken) as error:
            if temporary:
                temporary.unlink(missing_ok=True)

            self.send_json({"error": str(error)}, 400)


if __name__ == "__main__":
    address = "http://127.0.0.1:8000"
    move_to_folders()
    FERNET = unlock(RECORDS)

    with ThreadingHTTPServer(("127.0.0.1", 8000), Handler) as server:
        print(f"장부 검산 화면 {address}")
        print(f"저장 폴더 {RECORDS}")
        webbrowser.open(address)
        server.serve_forever()