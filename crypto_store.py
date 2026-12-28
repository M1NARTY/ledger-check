"""장부 암호화. 파일은 무작위 암호화 키로 암호화하고,
그 키를 비밀번호로 한 번 더 잠가 keys.json에 둡니다."""
import base64
import json
import os
from getpass import getpass

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt


def write_atomic(path, data):
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(data)
    temporary.replace(path)


def password_fernet(password, salt):
    kdf = Scrypt(salt=salt, length=32, n=2**15, r=8, p=1)
    return Fernet(base64.urlsafe_b64encode(kdf.derive(password.encode())))


def save_password(keyfile, key):
    while True:
        password = getpass("새 비밀번호 (8자 이상): ")
        if len(password) >= 8 and password == getpass("한 번 더: "):
            break
        print("8자 이상으로 똑같이 두 번 입력하세요.")

    salt = os.urandom(16)
    write_atomic(keyfile, json.dumps({
        "salt": salt.hex(),
        "wrapped": password_fernet(password, salt).encrypt(key).decode(),
        "check": Fernet(key).encrypt(b"ledger").decode()
    }).encode())


def is_plain(path):
    return path.read_bytes().lstrip().startswith(b"{")


def unlock(records):
    keyfile = records / "keys.json"
    files = [p for p in records.rglob("*.json") if p != keyfile]
    encrypted = [p for p in files if not is_plain(p)]

    if keyfile.exists():
        info = json.loads(keyfile.read_text())
        while True:
            entered = getpass("비밀번호 또는 암호화 키: ").strip()
            try:  # 먼저 암호화 키로 확인
                fernet = Fernet(entered.encode())
                fernet.decrypt(info["check"].encode())
                if input("비밀번호를 새로 정할까요? (y/N): ").lower() == "y":
                    save_password(keyfile, entered.encode())
                break
            except (ValueError, InvalidToken):
                pass
            try:
                wrapper = password_fernet(entered, bytes.fromhex(info["salt"]))
                fernet = Fernet(wrapper.decrypt(info["wrapped"].encode()))
                break
            except InvalidToken:
                print("맞지 않습니다. 다시 입력하세요.")

    elif encrypted:
        # keys.json을 잃어버려도 암호화 키가 있으면 복구합니다.
        print("keys.json이 없습니다. 기존 암호화 키가 필요합니다.")
        key = getpass("암호화 키: ").strip().encode()
        fernet = Fernet(key)
        fernet.decrypt(encrypted[0].read_bytes())
        save_password(keyfile, key)

    else:
        key = Fernet.generate_key()
        print("\n암호화 키 (다시 표시되지 않으니 안전한 곳에 보관하세요)")
        print(key.decode(), "\n")
        input("키를 적어 두었으면 Enter: ")
        save_password(keyfile, key)
        fernet = Fernet(key)

    # 남아 있는 평문 장부와 백업을 암호화합니다.
    plain = [p for p in files if is_plain(p)]
    for path in plain:
        write_atomic(path, fernet.encrypt(path.read_bytes()))
    if plain:
        print(f"평문 파일 {len(plain)}개를 암호화했습니다.")

    return fernet
