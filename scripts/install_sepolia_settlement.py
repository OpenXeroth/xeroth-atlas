"""Install a login-session LaunchAgent for the testnet signer on the operator's Mac."""
from pathlib import Path
import os
import plistlib
import shutil
import subprocess
import sys

if sys.platform != "darwin":
    raise SystemExit("This installer uses macOS launchd")
site = Path(__file__).resolve().parents[1] / "site"
private = Path.home() / ".config/xeroth-atlas/sepolia"
for required in ["operator.json", "finance-operator", "deployment.json"]:
    if not (private / required).is_file():
        raise SystemExit(f"Missing test installation file {required}")
node = shutil.which("node")
if not node or not (site / "node_modules/ethers").is_dir():
    raise SystemExit("Install the locked site dependencies before scheduling")
label = "ai.xeroth.atlas-sepolia-settlement"
folder = Path.home() / "Library/LaunchAgents"
folder.mkdir(parents=True, exist_ok=True)
dest = folder / (label + ".plist")
config = {
    "Label": label,
    "ProgramArguments": [node, str(site / "finance/run-sepolia.mjs")],
    "WorkingDirectory": str(site),
    "StartInterval": 300,
    "EnvironmentVariables": {"PATH": os.pathsep.join([str(Path(node).parent), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"])},
    "StandardOutPath": str(private / "settlement.log"),
    "StandardErrorPath": str(private / "settlement-errors.log"),
    "Umask": 0o077,
}
domain = f"gui/{os.getuid()}"
service = f"{domain}/{label}"
data = plistlib.dumps(config)
loaded = subprocess.run(["launchctl", "print", service], capture_output=True).returncode == 0
if loaded and dest.exists() and dest.read_bytes() == data:
    print("Sepolia settlement is installed")
else:
    if loaded:
        raise SystemExit("Stop the existing Sepolia job after any in-flight transaction before replacing it")
    dest.write_bytes(data)
    subprocess.run(["launchctl", "bootstrap", domain, str(dest)], check=True)
    print("Installed Sepolia settlement, every five minutes while logged in")
