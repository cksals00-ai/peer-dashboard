"""내 컴퓨터 전용 시험 서버: 정적 파일 + /mock-api(Apps Script와 같은 약속) + /__test-data/<이름>.
사용법:
  python3.12 -I tests/mock_server.py --root <저장소> --state <상태 폴더(저장소 밖)> --port 8770 [--data 이름=경로 ...]
- 127.0.0.1에만 열린다.
- 상태 폴더에 users.json·data.json·settings.json·secret.bin·setup_code.txt 를 둔다(처음 실행 때 setup_code.txt 생성).
- 비밀번호 해시·토큰 서명은 시험용(서버 실제 구현과 같은 '약속'만 맞춘다).
"""
import argparse
import base64
import datetime as dt
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

TOKEN_HOURS, LOCK_MAX, LOCK_SECONDS, MIN_PW = 12, 5, 600, 8
ROLES = ("admin", "uploader", "viewer")
EMAIL_RE = re.compile(r"^[A-Za-z0-9][^@\s]*@[^@\s]+\.[^@\s]+$")


def clean(s, n=100):
    """서버와 같은 규칙: 앞의 공백·=·+·-·@ 를 지운다(시트 수식 방지)."""
    return re.sub(r"^[\s=+\-@]+", "", str(s or "")).strip()[:n]


class Store:
    def __init__(self, folder):
        self.dir = folder
        os.makedirs(folder, exist_ok=True)
        sp = os.path.join(folder, "secret.bin")
        if not os.path.exists(sp):
            with open(sp, "wb") as f:
                f.write(secrets.token_bytes(32))
        self.secret = open(sp, "rb").read()
        cp = os.path.join(folder, "setup_code.txt")
        if not os.path.exists(cp) and not self.load("users", {}):
            with open(cp, "w") as f:
                f.write(secrets.token_urlsafe(9))
        self.fails = {}

    def path(self, name):
        return os.path.join(self.dir, f"{name}.json")

    def load(self, name, default):
        try:
            return json.load(open(self.path(name), encoding="utf-8"))
        except FileNotFoundError:
            return default

    def save(self, name, value):
        with open(self.path(name), "w", encoding="utf-8") as f:
            json.dump(value, f, ensure_ascii=False)

    def setup_code(self):
        try:
            return open(os.path.join(self.dir, "setup_code.txt")).read().strip()
        except FileNotFoundError:
            return None

    def close_setup(self):
        try:
            os.remove(os.path.join(self.dir, "setup_code.txt"))
        except FileNotFoundError:
            pass


def b64url(b):
    return base64.urlsafe_b64encode(b).decode()


def now_text():
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def hash_pw(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 1000).hex()


def public(email, u):
    p = {"email": email, "name": u["name"], "role": u["role"], "status": u["status"],
         "mustChange": bool(u.get("mustChange")), "lastLogin": u.get("lastLogin") or ""}
    if u.get("hidden"):
        p["hidden"] = True
    return p


class Api:
    def __init__(self, store):
        self.s = store
        self.news_fixture = ""

    def sign(self, email):
        p = b64url(json.dumps({"email": email, "exp": int(time.time() * 1000) + TOKEN_HOURS * 3600 * 1000}).encode())
        sig = b64url(hmac.new(self.s.secret, p.encode(), hashlib.sha256).digest())
        return f"{p}.{sig}"

    def auth(self, req, roles=None):
        tok = str(req.get("token") or "")
        if "." not in tok:
            return None, {"ok": False, "error": "unauthorized"}
        p, sig = tok.split(".", 1)
        good = b64url(hmac.new(self.s.secret, p.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, good):
            return None, {"ok": False, "error": "unauthorized"}
        try:
            payload = json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))
        except Exception:
            return None, {"ok": False, "error": "unauthorized"}
        if payload.get("exp", 0) < time.time() * 1000:
            return None, {"ok": False, "error": "unauthorized"}
        users = self.s.load("users", {})
        u = users.get(payload.get("email"))
        if not u or u["status"] != "active":
            return None, {"ok": False, "error": "unauthorized"}
        if roles and u["role"] not in roles:
            return None, {"ok": False, "error": "forbidden"}
        return (payload["email"], u), None

    def locked(self, key):
        n, until = self.s.fails.get(key, (0, 0))
        return n >= LOCK_MAX and until > time.time()

    def fail(self, key):
        n, until = self.s.fails.get(key, (0, 0))
        if until < time.time():
            n = 0
        self.s.fails[key] = (n + 1, time.time() + LOCK_SECONDS)

    # ---- actions ----
    def ping(self, req):
        users = self.s.load("users", {})
        return {"ok": True, "needsSetup": not any(u["role"] == "admin" for u in users.values())}

    def setup(self, req):
        users = self.s.load("users", {})
        code = self.s.setup_code()
        if any(u["role"] == "admin" for u in users.values()) or not code:
            return {"ok": False, "error": "setup_closed"}
        if self.locked("setup"):
            return {"ok": False, "error": "locked"}
        if not hmac.compare_digest(str(req.get("code") or ""), code):
            self.fail("setup")
            return {"ok": False, "error": "bad_code"}
        email = str(req.get("email") or "").strip().lower()
        name = clean(req.get("name"), 60)
        pw = str(req.get("password") or "")
        if not EMAIL_RE.match(email) or not name:
            return {"ok": False, "error": "bad_request"}
        if len(pw) < MIN_PW:
            return {"ok": False, "error": "weak_password"}
        salt = secrets.token_hex(16)
        users[email] = {"name": name, "role": "admin", "status": "active", "salt": salt, "hash": hash_pw(pw, salt),
                        "mustChange": False, "createdAt": now_text(), "lastLogin": now_text()}
        self.s.save("users", users)
        self.s.close_setup()
        return {"ok": True, "token": self.sign(email), "user": public(email, users[email])}

    def login(self, req):
        email = str(req.get("email") or "").strip().lower()
        pw = str(req.get("password") or "")
        key = "login:" + email
        if self.locked(key):
            return {"ok": False, "error": "locked"}
        users = self.s.load("users", {})
        u = users.get(email)
        if not u or hash_pw(pw, u["salt"]) != u["hash"]:
            self.fail(key)
            return {"ok": False, "error": "locked" if self.locked(key) else "bad_login"}
        if u["status"] != "active":
            return {"ok": False, "error": "disabled"}
        self.s.fails.pop(key, None)
        u["lastLogin"] = now_text()
        self.s.save("users", users)
        return {"ok": True, "token": self.sign(email), "user": public(email, u)}

    def me(self, req):
        who, err = self.auth(req)
        return err or {"ok": True, "user": public(*who)}

    def change_password(self, req):
        who, err = self.auth(req)
        if err:
            return err
        email, _ = who
        users = self.s.load("users", {})
        u = users[email]
        old, new = str(req.get("oldPassword") or ""), str(req.get("newPassword") or "")
        if hash_pw(old, u["salt"]) != u["hash"]:
            return {"ok": False, "error": "bad_login"}
        if len(new) < MIN_PW:
            return {"ok": False, "error": "weak_password"}
        if new == old:
            return {"ok": False, "error": "same_password"}
        u["salt"] = secrets.token_hex(16)
        u["hash"] = hash_pw(new, u["salt"])
        u["mustChange"] = False
        self.s.save("users", users)
        return {"ok": True, "token": self.sign(email), "user": public(email, u)}

    def get_data(self, req):
        who, err = self.auth(req)
        if err:
            return err
        kind = str(req.get("kind") or "collected")
        store = self.s.load("data", {}).get(kind, {})
        periods = sorted(store.keys(), reverse=True)
        want = str(req.get("period") or "") or (periods[0] if periods else None)
        item = store.get(want) if want else None
        return {"ok": True, "data": item["data"] if item else None, "periods": periods,
                "meta": {k: item[k] for k in ("period", "uploadedAt", "uploadedBy", "fileName")} if item else None,
                "settings": self.s.load("settings", {}), "user": public(*who)}

    def save_data(self, req):
        who, err = self.auth(req, roles=("admin", "uploader"))
        if err:
            return err
        kind, period, data = req.get("kind"), str(req.get("period") or ""), req.get("data")
        kinds = {"collected": r"\d{4}-\d{2}", "rates": r"\d{4}", "status": r"\d{4}-\d{2}", "ota": r"\d{4}-\d{2}-\d{2}"}
        if kind not in kinds or not re.fullmatch(kinds[kind], period) or not isinstance(data, dict) or data.get("kind") != kind or data.get("period") != period:
            return {"ok": False, "error": "bad_request"}
        allp = self.s.load("data", {})
        allp.setdefault(kind, {})[period] = {"period": period, "data": data, "uploadedAt": now_text(),
                                              "uploadedBy": "" if who[1].get("hidden") else who[1]["name"],
                                              "fileName": clean(req.get("fileName"), 200)}
        self.s.save("data", allp)
        return {"ok": True}

    def save_settings(self, req):
        who, err = self.auth(req, roles=("admin", "uploader"))
        if err:
            return err
        incoming = req.get("settings") or {}
        cur = self.s.load("settings", {})
        if "ownCompany" in incoming:
            cur["ownCompany"] = str(incoming["ownCompany"])[:100]
        self.s.save("settings", cur)
        return {"ok": True, "settings": cur}

    def users_list(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        users = self.s.load("users", {})
        seen = [(e, u) for e, u in sorted(users.items()) if not u.get("hidden") or who[1].get("hidden")]
        return {"ok": True, "users": [public(e, u) for e, u in seen]}

    def users_upsert(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        x = req.get("user") or {}
        email = str(x.get("email") or "").strip().lower()
        name = clean(x.get("name"), 60)
        role, status = x.get("role"), x.get("status") or "active"
        if not EMAIL_RE.match(email) or role not in ROLES or status not in ("active", "disabled"):
            return {"ok": False, "error": "bad_request"}
        users = self.s.load("users", {})
        if email == who[0] and (role != users[email]["role"] or status != users[email]["status"]):
            return {"ok": False, "error": "self_change"}
        if email in users and users[email].get("hidden") and not who[1].get("hidden"):
            return {"ok": False, "error": "exists"}
        if email in users:
            u = users[email]
            u["role"], u["status"] = role, status
            if name:
                u["name"] = name
        else:
            tmp = str(req.get("tempPassword") or "")
            if not name:
                return {"ok": False, "error": "bad_request"}
            if len(tmp) < MIN_PW:
                return {"ok": False, "error": "weak_password"}
            salt = secrets.token_hex(16)
            users[email] = {"name": name, "role": role, "status": status, "salt": salt, "hash": hash_pw(tmp, salt),
                            "mustChange": True, "createdAt": now_text(), "lastLogin": ""}
        self.s.save("users", users)
        return {"ok": True}

    def users_reset(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        email = str(req.get("email") or "").strip().lower()
        tmp = str(req.get("tempPassword") or "")
        users = self.s.load("users", {})
        if email not in users or (users[email].get("hidden") and not who[1].get("hidden")):
            return {"ok": False, "error": "not_found"}
        if len(tmp) < MIN_PW:
            return {"ok": False, "error": "weak_password"}
        u = users[email]
        u["salt"] = secrets.token_hex(16)
        u["hash"] = hash_pw(tmp, u["salt"])
        u["mustChange"] = True
        self.s.save("users", users)
        self.s.fails.pop("login:" + email, None)
        return {"ok": True}

    # ---- 뉴스(시험용: 서버 코드로 미리 만든 응답 파일을 돌려준다) ----
    def get_news(self, req):
        who, err = self.auth(req)
        if err:
            return err
        return self.s.load("news", {"ok": True, "items": [], "companies": [], "topics": ["상품·프로모션", "개관·리뉴얼", "투자·매각", "실적", "회원권", "사고·이슈", "기타"], "queryCount": 0, "lastRun": ""})

    def news_config_get(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        return {"ok": True, "config": self.s.load("news_config", {"companies": [], "exclude": []})}

    def news_config_save(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        c = req.get("config") or {}
        if not isinstance(c.get("companies"), list) or len(c["companies"]) > 20:
            return {"ok": False, "error": "bad_request"}
        lst = lambda v, n, m: [clean(x, m) for x in (v or []) if clean(x, m)][:n]
        cos = [{"name": clean(x.get("name"), 30), "queries": lst(x.get("queries"), 20, 40), "exclude": lst(x.get("exclude"), 30, 40)} for x in c["companies"]]
        cfg = {"companies": [x for x in cos if x["name"] and x["queries"]], "exclude": lst(c.get("exclude"), 50, 40)}
        self.s.save("news_config", cfg)
        return {"ok": True, "config": cfg}

    def news_run(self, req):
        who, err = self.auth(req, roles=("admin",))
        if err:
            return err
        if not self.news_fixture:
            return {"ok": True, "added": 0, "total": 0, "failed": 0}
        data = json.load(open(self.news_fixture, encoding="utf-8"))
        self.s.save("news", data)
        return {"ok": True, "added": len(data.get("items", [])), "total": len(data.get("items", [])), "failed": 0}

    def handle(self, req):
        fn = getattr(self, str(req.get("action") or ""), None)
        if not fn or str(req.get("action")).startswith("_") or req.get("action") in ("sign", "auth", "locked", "fail", "handle", "news_fixture"):
            return {"ok": False, "error": "bad_request", "message": "unknown action"}
        return fn(req)


class Handler(SimpleHTTPRequestHandler):
    api = None
    test_data = {}

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/__test-data/"):
            name = self.path.split("/__test-data/", 1)[1].split("?")[0]
            p = self.test_data.get(name)
            if not p:
                self.send_error(404)
                return
            body = open(p, "rb").read()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/mock-api":
            self.send_error(404)
            return
        n = int(self.headers.get("Content-Length") or 0)
        try:
            req = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
        except Exception:
            req = {}
        out = json.dumps(self.api.handle(req), ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--state", required=True)
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--data", action="append", default=[])
    ap.add_argument("--news", default="")
    a = ap.parse_args()
    Handler.api = Api(Store(a.state))
    Handler.api.news_fixture = a.news
    Handler.test_data = dict(x.split("=", 1) for x in a.data)
    ThreadingHTTPServer.request_queue_size = 128  # 기본 5개면 모듈 여러 개를 한꺼번에 받을 때 연결이 끊긴다
    ThreadingHTTPServer.daemon_threads = True
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), partial(Handler, directory=a.root))
    print(f"mock server http://127.0.0.1:{a.port}/?api=mock", flush=True)
    srv.serve_forever()


main()
