"""Portable one-command launcher for the Library Catalog, Membership and Lending System.

Works on Windows (and macOS/Linux) without hardcoding machine-specific paths:
- Reuses MySQL if port 3306 is already open (e.g. Windows service or Workbench)
- Otherwise tries to start an installed MySQL service or local mysqld.exe
- Auto-detects JAVA_HOME if java is not already on PATH
- Runs `npm install` automatically if frontend/node_modules is missing
- Launches Spring Boot backend (8080) and Angular frontend (4200) in parallel
- Opens the browser automatically once both respond 200 OK
- Cleanly stops every process it started on Ctrl+C

Optional environment variable overrides:
    MYSQL_HOST, MYSQL_PORT, MYSQL_EXE, MYSQL_DATADIR, API_PORT, UI_PORT, JAVA_HOME

Usage:
    python start_demo.py
    python start_demo.py --url http://localhost:4200/batch-add
    python start_demo.py --no-browser
    python start_demo.py --smoke-test
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"
LOCAL_PROPS = BACKEND_DIR / "src" / "main" / "resources" / "application-local.properties"

MYSQL_HOST = os.environ.get("MYSQL_HOST", "127.0.0.1")
MYSQL_PORT = int(os.environ.get("MYSQL_PORT", "3306"))
API_PORT = int(os.environ.get("API_PORT", "8080"))
UI_PORT = int(os.environ.get("UI_PORT", "4200"))

API_HEALTH_URL = f"http://127.0.0.1:{API_PORT}/api/books"
UI_HEALTH_URLS = (f"http://localhost:{UI_PORT}/", f"http://127.0.0.1:{UI_PORT}/")
DEFAULT_BROWSER_URL = f"http://localhost:{UI_PORT}"

log_lock = threading.Lock()


def log(tag: str, message: str) -> None:
    with log_lock:
        print(f"[{tag}] {message}", flush=True)


def is_port_open(host: str, port: int, timeout: float = 0.5) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        return sock.connect_ex((host, port)) == 0


def is_http_ready(url: str, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return 200 <= resp.status < 400
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def is_ui_ready() -> bool:
    return any(is_http_ready(url, timeout=1.0) for url in UI_HEALTH_URLS)


def wait_for(predicate, label: str, timeout_s: float, watch_procs: list[tuple[str, subprocess.Popen]]) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        for name, proc in watch_procs:
            code = proc.poll()
            if code is not None:
                raise RuntimeError(f"{name} exited unexpectedly with code {code} while waiting for {label}.")
        if predicate():
            return
        time.sleep(0.5)
    raise TimeoutError(f"Timed out after {int(timeout_s)}s waiting for {label}.")


def stream_output(tag: str, pipe) -> None:
    try:
        for raw_line in iter(pipe.readline, ""):
            line = raw_line.rstrip("\r\n")
            if line:
                log(tag, line)
    except Exception:
        pass
    finally:
        try:
            pipe.close()
        except Exception:
            pass


def spawn_process(
    tag: str,
    cmd: list[str],
    cwd: Path,
    env: dict[str, str] | None = None,
) -> subprocess.Popen:
    kwargs: dict = {
        "cwd": str(cwd),
        "stdout": subprocess.PIPE,
        "stderr": subprocess.STDOUT,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "bufsize": 1,
        "env": env,
    }
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP

    proc = subprocess.Popen(cmd, **kwargs)
    threading.Thread(target=stream_output, args=(tag, proc.stdout), daemon=True).start()
    return proc


def stop_process_tree(tag: str, proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    log("LAUNCHER", f"Stopping {tag} (PID {proc.pid})...")
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/T", "/F", "/PID", str(proc.pid)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    else:
        proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


def find_java_home() -> Path | None:
    java_name = "java.exe" if os.name == "nt" else "java"
    candidates: list[Path] = []

    if os.name == "nt":
        for root_dir in (
            Path(r"C:\Program Files\Eclipse Adoptium"),
            Path(r"C:\Program Files\Java"),
            Path(r"C:\Program Files\Microsoft"),
            Path(r"C:\Program Files\Amazon Corretto"),
        ):
            if root_dir.exists():
                # Prefer newest version (e.g. jdk-21... over jdk-17...)
                candidates.extend(sorted(root_dir.glob("jdk*"), reverse=True))
        candidates.append(Path(r"C:\Program Files\Android\Android Studio\jbr"))
    else:
        if shutil.which("/usr/libexec/java_home"):
            res = subprocess.run(["/usr/libexec/java_home"], capture_output=True, text=True, check=False)
            if res.returncode == 0 and res.stdout.strip():
                candidates.append(Path(res.stdout.strip()))

    for cand in candidates:
        if (cand / "bin" / java_name).exists():
            return cand
    return None


def build_backend_env() -> dict[str, str]:
    env = os.environ.copy()
    if env.get("JAVA_HOME") and (Path(env["JAVA_HOME"]) / "bin").exists():
        return env
    if shutil.which("java"):
        return env

    found = find_java_home()
    if found:
        env["JAVA_HOME"] = str(found)
        env["PATH"] = f"{found / 'bin'}{os.pathsep}{env.get('PATH', '')}"
        log("LAUNCHER", f"Using auto-detected JAVA_HOME: {found}")
        return env

    raise FileNotFoundError(
        "Java (JDK 21+) was not found. Install JDK 21 or set JAVA_HOME before running start_demo.py."
    )


def find_mysql_service_windows() -> str | None:
    """Finds a Windows service name starting with MySQL (e.g. MySQL80, MySQL84)."""
    res = subprocess.run(
        ["sc", "query", "type=", "service", "state=", "all"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if res.returncode != 0:
        return None
    matches = re.findall(r"SERVICE_NAME:\s*(MySQL\S*)", res.stdout, flags=re.IGNORECASE)
    return sorted(matches, reverse=True)[0] if matches else None


def find_mysqld_binary() -> tuple[Path, Path | None] | None:
    """Returns (mysqld_path, basedir_or_none) if found via env, PATH, or Program Files."""
    env_exe = os.environ.get("MYSQL_EXE")
    if env_exe and Path(env_exe).exists():
        exe = Path(env_exe)
        return exe, exe.parent.parent if exe.parent.name.lower() == "bin" else None

    if os.name == "nt":
        mysql_root = Path(r"C:\Program Files\MySQL")
        if mysql_root.exists():
            for server_dir in sorted(mysql_root.glob("MySQL Server*"), reverse=True):
                exe = server_dir / "bin" / "mysqld.exe"
                if exe.exists():
                    return exe, server_dir

    which_mysqld = shutil.which("mysqld")
    if which_mysqld:
        return Path(which_mysqld), None

    return None


def find_portable_datadir() -> Path | None:
    env_dir = os.environ.get("MYSQL_DATADIR")
    if env_dir and Path(env_dir).exists():
        return Path(env_dir)

    if os.name == "nt":
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        if local_app_data:
            cand = Path(local_app_data) / "MySQL-LibraryTest" / "data"
            if cand.exists():
                return cand
    return None


def ensure_mysql(managed: list[tuple[str, subprocess.Popen]]) -> None:
    if is_port_open(MYSQL_HOST, MYSQL_PORT):
        log("LAUNCHER", f"MySQL is already running on {MYSQL_HOST}:{MYSQL_PORT} (reusing it).")
        return

    # Option 1: Start installed Windows MySQL service (common on teammate laptops)
    if os.name == "nt":
        svc = find_mysql_service_windows()
        if svc:
            log("LAUNCHER", f"Attempting to start Windows service '{svc}'...")
            res = subprocess.run(["net", "start", svc], capture_output=True, text=True, check=False)
            if res.returncode == 0 or is_port_open(MYSQL_HOST, MYSQL_PORT):
                wait_for(
                    lambda: is_port_open(MYSQL_HOST, MYSQL_PORT),
                    f"MySQL service '{svc}' ({MYSQL_HOST}:{MYSQL_PORT})",
                    30,
                    managed,
                )
                log("LAUNCHER", f"MySQL service '{svc}' is ready.")
                return
            log("LAUNCHER", f"Could not start service '{svc}' (may need Administrator). Trying local mysqld...")

    # Option 2: Start local portable mysqld with a detected datadir
    binary = find_mysqld_binary()
    datadir = find_portable_datadir()
    if binary and datadir:
        exe, basedir = binary
        cmd = [str(exe)]
        if basedir:
            cmd.append(f"--basedir={basedir}")
        cmd.extend([
            f"--datadir={datadir}",
            f"--bind-address={MYSQL_HOST}",
            f"--port={MYSQL_PORT}",
            "--mysqlx=OFF",
            "--console",
        ])
        log("LAUNCHER", f"Starting local MySQL ({exe.name})...")
        mysql_proc = spawn_process("MYSQL", cmd, ROOT)
        managed.append(("MYSQL", mysql_proc))
        wait_for(
            lambda: is_port_open(MYSQL_HOST, MYSQL_PORT),
            f"MySQL ({MYSQL_HOST}:{MYSQL_PORT})",
            60,
            managed,
        )
        log("LAUNCHER", "MySQL is ready.")
        return

    raise RuntimeError(
        f"MySQL is not listening on {MYSQL_HOST}:{MYSQL_PORT}. "
        "Start MySQL (via Windows Services / Workbench / Homebrew) and re-run start_demo.py, "
        "or pass --skip-mysql if using a remote DB."
    )


def npm_executable() -> str:
    return "npm.cmd" if os.name == "nt" else "npm"


def ensure_frontend_deps() -> None:
    npm_cmd = npm_executable()
    if not shutil.which(npm_cmd):
        raise FileNotFoundError("Node.js / npm was not found on PATH. Install Node.js LTS and retry.")

    if not (FRONTEND_DIR / "node_modules").exists():
        log("LAUNCHER", "frontend/node_modules missing — running npm install...")
        cmd = ["cmd.exe", "/c", npm_cmd, "install"] if os.name == "nt" else [npm_cmd, "install"]
        res = subprocess.run(cmd, cwd=str(FRONTEND_DIR), check=False)
        if res.returncode != 0:
            raise RuntimeError("npm install failed. Fix the error above and re-run start_demo.py.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Portable launcher for the Library System (MySQL + Spring Boot + Angular).")
    parser.add_argument("--no-browser", action="store_true", help="Do not open the browser automatically.")
    parser.add_argument("--skip-mysql", action="store_true", help="Skip MySQL check/startup (for remote DBs).")
    parser.add_argument("--url", default=DEFAULT_BROWSER_URL, help=f"URL to open (default: {DEFAULT_BROWSER_URL}).")
    parser.add_argument("--smoke-test", action="store_true", help="Wait until all services are healthy, then shut down cleanly.")
    args = parser.parse_args()

    if not BACKEND_DIR.exists() or not FRONTEND_DIR.exists():
        log("LAUNCHER", f"ERROR: Expected backend/ and frontend/ inside {ROOT}.")
        return 1

    if not LOCAL_PROPS.exists():
        log(
            "LAUNCHER",
            "WARNING: backend/src/main/resources/application-local.properties not found. "
            "Make sure DB credentials are configured there or via environment variables.",
        )

    managed: list[tuple[str, subprocess.Popen]] = []

    try:
        # 1. MySQL
        if not args.skip_mysql:
            ensure_mysql(managed)

        # 2. Spring Boot backend
        if is_http_ready(API_HEALTH_URL):
            log("LAUNCHER", f"Backend API is already responding on port {API_PORT} (reusing it).")
        elif is_port_open("127.0.0.1", API_PORT):
            raise RuntimeError(f"Port {API_PORT} is already in use, but {API_HEALTH_URL} did not respond 200 OK.")
        else:
            backend_env = build_backend_env()
            log("LAUNCHER", "Starting Spring Boot backend...")
            backend_cmd = (
                ["cmd.exe", "/c", "mvnw.cmd", "spring-boot:run"]
                if os.name == "nt"
                else ["./mvnw", "spring-boot:run"]
            )
            backend_proc = spawn_process("API", backend_cmd, BACKEND_DIR, env=backend_env)
            managed.append(("API", backend_proc))

        # 3. Angular frontend (starts in parallel with Spring Boot)
        if is_ui_ready():
            log("LAUNCHER", f"Frontend UI is already responding on port {UI_PORT} (reusing it).")
        elif is_port_open("127.0.0.1", UI_PORT):
            raise RuntimeError(f"Port {UI_PORT} is already in use, but {UI_HEALTH_URLS[0]} did not respond 200 OK.")
        else:
            ensure_frontend_deps()
            log("LAUNCHER", "Starting Angular frontend...")
            npm_cmd = npm_executable()
            frontend_cmd = (
                ["cmd.exe", "/c", npm_cmd, "start", "--", "--port", str(UI_PORT)]
                if os.name == "nt"
                else [npm_cmd, "start", "--", "--port", str(UI_PORT)]
            )
            frontend_proc = spawn_process("UI", frontend_cmd, FRONTEND_DIR)
            managed.append(("UI", frontend_proc))

        # 4. Wait for both API and UI to respond 200 OK
        log("LAUNCHER", "Waiting for backend API and Angular dev server...")
        wait_for(lambda: is_http_ready(API_HEALTH_URL), f"Backend API ({API_HEALTH_URL})", 150, managed)
        log("LAUNCHER", f"Backend API is ready: {API_HEALTH_URL}")

        wait_for(is_ui_ready, f"Frontend UI ({UI_HEALTH_URLS[0]})", 150, managed)
        log("LAUNCHER", f"Frontend UI is ready: {args.url}")

        if args.smoke_test:
            log("LAUNCHER", "Smoke test passed — all services responded 200 OK.")
            return 0

        if not args.no_browser:
            log("LAUNCHER", f"Opening {args.url} in your default browser...")
            webbrowser.open(args.url)

        log("LAUNCHER", "Demo stack is running. Press Ctrl+C to stop all services started by this script.")
        while True:
            for name, proc in managed:
                code = proc.poll()
                if code is not None:
                    log("LAUNCHER", f"{name} exited unexpectedly with code {code}. Shutting down remaining services...")
                    return 1
            time.sleep(1)

    except KeyboardInterrupt:
        log("LAUNCHER", "Ctrl+C received — shutting down...")
        return 0
    except Exception as exc:
        log("LAUNCHER", f"ERROR: {exc}")
        return 1
    finally:
        # Stop in reverse order: UI -> API -> MySQL (only processes we spawned)
        for name, proc in reversed(managed):
            stop_process_tree(name, proc)
        log("LAUNCHER", "All managed processes stopped.")


if __name__ == "__main__":
    sys.exit(main())
