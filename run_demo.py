"""Start the demo: database, built web app and API on http://127.0.0.1:8000.

python run_demo.py          this computer only
python run_demo.py --lan    also reachable from phones on the same network (demo passwords: trusted networks only)
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
python = ROOT / "api" / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")

subprocess.run(["docker", "compose", "up", "-d", "--wait"], cwd=ROOT, check=True)
if not (ROOT / "web" / "dist" / "index.html").exists():
    subprocess.run("npm ci && npm run build", cwd=ROOT / "web", shell=True, check=True)
env_file = ["--env-file", str(ROOT / ".env")] if (ROOT / ".env").exists() else []  # for example GEMINI_API_KEY
host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
sys.exit(subprocess.run([str(python), "-m", "uvicorn", "app.main:app", "--host", host, "--port", "8000", *env_file],
                        cwd=ROOT / "api", env={**os.environ, "DEMO_MODE": "1"}).returncode)
