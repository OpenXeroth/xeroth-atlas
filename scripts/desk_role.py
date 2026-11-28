"""Set a role for an identified existing account using the D1 operator identity."""

import argparse
import json
from pathlib import Path
import subprocess
import uuid

ROOT = Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser()
p.add_argument("--config", required=True)
p.add_argument("--account", type=uuid.UUID, required=True)
p.add_argument("--role", choices=["contributor", "reviewer", "editor"], required=True)
p.add_argument("--remote", action="store_true")
a = p.parse_args()
query = f"UPDATE desk_accounts SET role='{a.role}' WHERE id='{a.account}' AND disabled=0 RETURNING id,credit,role"
r = subprocess.run(
    [
        str(ROOT / "site/node_modules/.bin/wrangler"),
        "--config",
        str(Path(a.config).resolve()),
        "d1",
        "execute",
        "DB",
        "--remote" if a.remote else "--local",
        "--command",
        query,
        "--json",
    ],
    capture_output=True,
    text=True,
    check=True,
)
rows = json.loads(r.stdout)[0]["results"]
if len(rows) != 1:
    raise SystemExit("Unknown or disabled account")
print(json.dumps(rows[0]))
