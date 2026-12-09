# peer-dashboard

부서 내부용 실적 비교 대시보드. 로그인한 사람만 숫자를 볼 수 있다.

- 화면은 이 저장소의 정적 파일(GitHub Pages)이다. **실적 숫자와 원본 엑셀은 이 저장소에 없다.** 숫자는 로그인 후 서버(Google Apps Script)에서만 내려받는다.
- 엑셀은 브라우저에서 읽어 숫자만 서버에 저장한다(원본 파일은 저장하지 않음).

## 구조
| 경로 | 내용 |
|---|---|
| `index.html`, `css/` | 화면 틀 |
| `js/xlsx-read.js` | 외부 라이브러리 없는 xlsx 리더(브라우저·node 공용) |
| `js/parse-*.js` | 엑셀 형식 검사와 숫자 추출 |
| `js/*-model.js` | 화면에 쓰는 계산(순수 함수) |
| `js/views/` | 화면 |
| `gas/Code.gs` | 서버(계정·토큰·데이터 저장) |
| `tests/` | 시험(실제 엑셀·결과물은 커밋하지 않음) |

## 시험
```bash
# 엑셀 리더 전 칸 대조 (openpyxl과 비교)
node tests/node/dump_cells.mjs <파일.xlsx> <출력.json>
python3.12 -I tests/py/compare_cells.py <파일.xlsx> <출력.json>

# 취합 파일 파서 대조 + 형식 오류 시험
node tests/node/run_parse.mjs <취합.xlsx> <출력.json>
python3.12 -I tests/py/compare_collected.py <취합.xlsx> <출력.json> [기대값.json]
PEER_COLLECTED_XLSX=<취합.xlsx> PEER_STATUS_XLSX=<현황.xlsx> node --test tests/node/test_parse.mjs

# 숫자 형식·화면 계산, 서버(가짜 구글 서비스 위에서)
node --test tests/node/test_model.mjs tests/node/test_gas.mjs

# 내 컴퓨터에서 화면 시험: http://127.0.0.1:8770/?api=mock
python3.12 -I tests/mock_server.py --root . --state <저장소 밖 폴더> --data collected.xlsx=<취합.xlsx>

# 배포된 서버 비로그인 점검
tests/api_smoke.sh <웹앱 URL>
```

## 배포
1. 새 구글 시트 → 확장 프로그램 → Apps Script → `gas/Code.gs` 내용을 붙여 넣기.
2. 배포 → 새 배포 → 웹앱(실행: 나, 액세스: 모든 사용자) → 주소를 `js/config.js`의 `API_URL`에 넣기.
3. 프로젝트 설정 → 스크립트 속성에 `SETUP_CODE`(1회용 코드) 추가 → 화면에서 관리자 만들기.

## 보안 메모
- 비밀키·설정 코드·관리자 정보는 Apps Script 설정(Script Properties)에만 둔다.
- 파일에서 온 글자는 화면에 textContent로만 넣는다.
