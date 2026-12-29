# LedgerCheck: 학과 장부 검산
 
학과별·학기별 장부를 입력해 잔액과 월말 합계를 검산하는 로컬 웹 앱입니다.
데이터는 내 컴퓨터에 암호화해 저장합니다.
 
## 주요 기능
 
- 거래별 잔액과 월 수입·지출·월말 잔액 검산
- 전월 월말 잔액과 이월액 대조 및 경고
- 영수증 번호 중복, 날짜 오류 확인
- 학기별 장부 목록, 월별 특이사항 기록
- 월별 장부가 여러 쪽으로 나뉘면 이어지는 쪽을 추가해 잔액과 월 합계에 함께 반영
- 금액 쉼표 자동 입력, 거래 삭제 실행 취소
- 1차·2차 검산 결과를 HTML 파일로 저장
- 장부 암호화(비밀번호 또는 암호화 키), 하루 한 번 백업
 
## 실행 방법
 
Python 3.8 이상과 최신 브라우저가 필요합니다.
 
```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python server.py
```
 
브라우저에서 `http://127.0.0.1:8000`이 열립니다.
 
처음 실행하면 암호화 키가 한 번 표시되고 비밀번호를 정합니다.
다음부터는 비밀번호나 암호화 키 중 하나를 입력합니다.
**둘 다 잃어버리면 장부를 복구할 수 없습니다.**
 
## 사용 방법
 
1. 학과명, 년도, 학기를 입력하고 장부를 엽니다.
2. 월을 선택하고 전월이월액과 거래를 입력합니다.
   장부가 `12월`, `12월-1`, `12월-2`로 이어지면 ‘이어지는 장부 쪽 추가’를 누릅니다.
   거래를 추가할 쪽을 선택하면 해당 쪽 끝에 거래가 들어갑니다.
   잔액은 쪽을 넘어 이어지고 월말 검산은 모든 쪽의 거래를 합산합니다.
3. 인쇄된 장부의 금액을 입력해 검산 결과와 경고를 확인합니다.
4. 필요하면 감사 차수를 고르고 결과 파일을 저장합니다.
 
## 입력 규칙
 
- 1학기는 3–8월, 2학기는 9월–다음 해 2월입니다.
- 년도는 학기가 시작한 해를 입력합니다.
- 금액은 원 단위 정수입니다.
- 값이 없으면 `-`를 입력할 수 있습니다. 이월액과 월 합계의 `-`는 0원입니다.
- 감사 차수는 결과 파일의 이름과 제목에만 반영됩니다.
 
## 파일 구성
 
| 파일 | 역할 |
|---|---|
| `index.html` | 화면 |
| `app.js` | 입력, 검산, 결과 파일 생성 |
| `server.py` | 로컬 서버, 저장, 백업 |
| `crypto_store.py` | 암호화와 잠금 해제 |
 
## 주의
 
- 장부는 `records/` 폴더에 저장되며 Git에 올리지 않습니다.
- 검산 결과 파일은 **암호화되지 않습니다.**
- 파일 이름과 폴더 이름의 학과명은 암호화되지 않습니다.
- 내 컴퓨터에서 쓰는 용도이며 인터넷 공개용 서버가 아닙니다.
 
 ## AI 도구 사용

이 프로젝트는 GPT와 Claude의 도움을 받아 코드와 문서를 작성했습니다.
기능 요구사항 정의, 실행 확인, 최종 검토는 작성자가 진행했습니다.

## Development checks

Run available Node and Python tests together from the repository root.

```bash
python3 scripts/check.py
```

Use `--suite node` or `--suite python` for a focused run. The runner uses the
local virtual environment for Python tests when available and reports failures
with their output.
