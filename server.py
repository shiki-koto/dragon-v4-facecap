import argparse
import json
import math
import os
import re
import socket
import sys
import threading
import time
import urllib.parse
import urllib.request
import uuid
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
DATA_DIR = BASE_DIR / "data"

APP_ID = "dragon-v4-facecap"
APP_VERSION = "4.4.1"
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 17763
LOCAL_HOST_RE = re.compile(r"^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$", re.IGNORECASE)

HAIR_LIMITS = {
    "hairStrength": (0.0, 1.7),
    "hairGravity": (0.0, 1.8),
    "hairDamping": (0.18, 1.0),
}

DEFAULT_TRACKING_PARAMS = {
    "gather": 1.0,
    "raise": 1.0,
    "blinkL": 1.55,
    "blinkR": 1.5,
    "wideL": 1.5,
    "wideR": 1.5,
    "gazeX": 2.5,
    "gazeY": 2.5,
    "liftL": 1.0,
    "liftR": 1.0,
    "knitL": 1.0,
    "knitR": 1.0,
    "outerL": 1.0,
    "outerR": 1.0,
    "inner": 1.0,
    "jaw": 1.5,
    "smile": 1.5,
    "frown": 1.5,
    "round": 1.5,
    "pout": 1.5,
    "stretch": 1.5,
    "press": 1.0,
    "puff": 1.0,
    "blush": 1.0,
    "yaw": 1.0,
    "pitch": 1.0,
    "roll": 1.0,
    "forward": 1.0,
    "backward": 1.0,
    "breath": 1.0,
    "hairStrength": 1.0,
    "hairGravity": 1.0,
    "hairDamping": 0.43,
}


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def _now_ms() -> int:
    return int(time.time() * 1000)


def _atomic_write_json(path: Path, payload: dict, *, indent: int | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{uuid.uuid4().hex[:8]}.tmp")
    text = json.dumps(payload, ensure_ascii=False, indent=indent)
    try:
        tmp.write_text(text, encoding="utf-8")
        last_err: OSError | None = None
        for _ in range(3):
            try:
                os.replace(tmp, path)
                return
            except OSError as exc:
                last_err = exc
                time.sleep(0.02)
        if last_err is not None:
            raise last_err
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


class TrackingParamStore:
    def __init__(self, data_dir: Path):
        self.lock = threading.Lock()
        self.path = data_dir / "tracking_params.json"
        self.params = dict(DEFAULT_TRACKING_PARAMS)
        self.saved = False
        self._load()

    def _sanitize(self, raw: dict, base: dict) -> dict:
        out = dict(base)
        for key in DEFAULT_TRACKING_PARAMS:
            if key not in raw:
                continue
            val = raw[key]
            if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val):
                continue
            lo, hi = HAIR_LIMITS.get(key, (0.0, 2.5))
            out[key] = round(max(lo, min(hi, float(val))), 2)
        return out

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return
        raw = payload.get("params") if isinstance(payload, dict) and isinstance(payload.get("params"), dict) else payload
        if isinstance(raw, dict):
            self.params = self._sanitize(raw, DEFAULT_TRACKING_PARAMS)
            self.saved = True

    def get(self) -> dict:
        with self.lock:
            return {
                "params": dict(self.params),
                "defaults": dict(DEFAULT_TRACKING_PARAMS),
                "saved": self.saved,
            }

    def save(self, raw: dict) -> dict:
        if not isinstance(raw, dict):
            raise ApiError("参数必须为对象", 400)
        source = raw.get("params") if isinstance(raw.get("params"), dict) else raw
        with self.lock:
            self.params = self._sanitize(source, self.params)
            self.saved = True
            _atomic_write_json(
                self.path,
                {"version": 1, "updatedAt": _now_ms(), "params": dict(self.params)},
                indent=2,
            )
            return {
                "ok": True,
                "params": dict(self.params),
                "defaults": dict(DEFAULT_TRACKING_PARAMS),
                "saved": True,
            }


class FacecapServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"
    daemon_threads = True

    def __init__(self, server_address, RequestHandlerClass, *, web_dir: Path, data_dir: Path):
        self.web_dir = web_dir
        self.tracking_params = TrackingParamStore(data_dir)
        super().__init__(server_address, RequestHandlerClass)

    def handle_error(self, *args):
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(*args)


class AppHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".mjs": "text/javascript; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".bin": "application/octet-stream",
        ".vert": "text/plain; charset=utf-8",
        ".frag": "text/plain; charset=utf-8",
    }

    def __init__(self, request, client_address, server, **kwargs):
        super().__init__(request, client_address, server, directory=str(server.web_dir), **kwargs)

    def log_message(self, *args):
        pass

    def list_directory(self, path):
        self.send_error(404)
        return None

    def _clean_path(self) -> str:
        return self.path.split("?", 1)[0]

    def _valid_host(self) -> bool:
        host = self.headers.get("Host", "")
        return bool(LOCAL_HOST_RE.match(host))

    def _valid_origin(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        host = self.headers.get("Host", "")
        return origin == f"http://{host}"

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Permissions-Policy", "camera=(self),microphone=()")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; media-src 'self' blob:; img-src 'self' data: blob:; "
            "script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
            "frame-ancestors 'self'",
        )
        super().end_headers()

    def _send_json(self, code: int, payload) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self, max_bytes: int):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise ApiError("无效请求长度", 400) from exc
        if length <= 0:
            return {}
        if length > max_bytes:
            raise ApiError("请求过大", 413)
        raw_bytes = self.rfile.read(length)
        try:
            return json.loads(raw_bytes.decode("utf-8"))
        except Exception as exc:
            raise ApiError("无效 JSON 请求", 400) from exc

    def do_GET(self):
        if not self._valid_host():
            return self.send_error(403)
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        if path == "/api/health":
            return self._send_json(200, {"app": APP_ID, "version": APP_VERSION})
        if path == "/api/tracking/params":
            return self._send_json(200, self.server.tracking_params.get())
        if path == "/":
            self.path = "/index.html" + (("?" + parsed.query) if parsed.query else "")
        return super().do_GET()

    def do_POST(self):
        if not self._valid_host() or not self._valid_origin():
            return self._send_json(403, {"error": "仅接受本地界面操作"})
        path = self._clean_path()
        if path == "/api/tracking/params":
            ctype = self.headers.get("Content-Type", "")
            if not ctype.lower().startswith("application/json"):
                return self._send_json(415, {"error": "需要 JSON 请求"})
            try:
                body = self._read_json_body(16384)
                return self._send_json(200, self.server.tracking_params.save(body))
            except ApiError as exc:
                return self._send_json(exc.status, {"error": str(exc)})
            except Exception as exc:
                return self._send_json(500, {"error": str(exc)})
        return self.send_error(404)


def create_server(
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    *,
    web_dir: Path = WEB_DIR,
    data_dir: Path = DATA_DIR,
) -> FacecapServer:
    return FacecapServer((host, port), AppHandler, web_dir=web_dir, data_dir=data_dir)


def _is_same_app_running(url: str) -> bool:
    try:
        with urllib.request.urlopen(url + "/api/health", timeout=1) as resp:
            payload = json.load(resp)
            return isinstance(payload, dict) and payload.get("app") == APP_ID
    except Exception:
        return False


def _is_port_in_use(host: str, port: int) -> bool:
    if port <= 0:
        return False
    try:
        with socket.create_connection((host, port), timeout=0.25):
            return True
    except OSError:
        return False


def main() -> None:
    env_port = os.environ.get("FACECAP_PORT", str(DEFAULT_PORT))
    parser = argparse.ArgumentParser(description="龙角少年 V4.4 本地 3D 面部捕捉服务")
    parser.add_argument("--host", default=DEFAULT_HOST, help=f"监听地址（默认 {DEFAULT_HOST}）")
    parser.add_argument("--port", type=int, default=int(env_port), help=f"监听端口（默认 {DEFAULT_PORT}）")
    parser.add_argument("--no-open", action="store_true", help="启动后不自动打开浏览器")
    args = parser.parse_args()

    url = f"http://{args.host}:{args.port}"

    def launch() -> None:
        if not args.no_open:
            webbrowser.open(url)

    def handle_busy(detail: str) -> None:
        if _is_same_app_running(url):
            print(f"服务已在运行：{url}", flush=True)
            launch()
            sys.exit(0)
        print(
            f"无法监听 {url}（{detail}）。端口可能被其他程序占用，请使用 --port 或设置环境变量 FACECAP_PORT 指定其他端口。",
            file=sys.stderr,
        )
        sys.exit(1)

    if _is_port_in_use(args.host, args.port):
        handle_busy("端口已被占用")

    try:
        server = create_server(args.host, args.port)
    except OSError as exc:
        handle_busy(str(exc))

    print(f"龙角少年 3D 面捕 v{APP_VERSION}  |  {url}\n按 Ctrl+C 或直接关闭此窗口即可退出", flush=True)
    launch()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
