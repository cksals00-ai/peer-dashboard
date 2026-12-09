#!/usr/bin/env bash
# 배포된 서버에서 로그인 없이 확인할 수 있는 것만 점검한다(실적 숫자·실제 비밀번호 없음).
# 사용법: tests/api_smoke.sh <웹앱 URL>
set -uo pipefail
URL="${1:?웹앱 URL을 넣어 주세요}"
FAIL=0

post() { curl -sS -L --max-time 40 -H 'Content-Type: text/plain;charset=utf-8' --data "$1" "$URL"; }
check() {
  local name="$1" want="$2" got="$3"
  if [[ "$got" == *"$want"* ]]; then echo "OK   $name"; else echo "FAIL $name → ${got:0:200}"; FAIL=1; fi
}

check "GET은 ping만" '"ok":true' "$(curl -sS -L --max-time 40 "$URL")"
check "POST ping" '"needsSetup"' "$(post '{"action":"ping"}')"
check "토큰 없이 자료 요청 → 거절" '"error":"unauthorized"' "$(post '{"action":"get_data","kind":"collected"}')"
check "위조 토큰 → 거절" '"error":"unauthorized"' "$(post '{"action":"get_data","kind":"collected","token":"eyJlbWFpbCI6IngifQ.abc"}')"
check "계정 목록(토큰 없음) → 거절" '"error":"unauthorized"' "$(post '{"action":"users_list"}')"
check "모르는 동작 → 거절" '"error":"bad_request"' "$(post '{"action":"hashPw_"}')"

EMAIL="smoke-$(date +%s)@example.invalid"
for i in 1 2 3 4; do post "{\"action\":\"login\",\"email\":\"$EMAIL\",\"password\":\"wrong-$i\"}" >/dev/null; done
check "없는 계정 5번 실패 → 잠금" '"error":"locked"' "$(post "{\"action\":\"login\",\"email\":\"$EMAIL\",\"password\":\"wrong-5\"}")"
exit $FAIL
