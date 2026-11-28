"""Set a role for an identified existing account using the D1 operator identity."""

import argparse
import json
from pathlib import Path
import subprocess
import uuid
from native_operator import call

ROOT = Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser()
p.add_argument("--config", required=True)
p.add_argument("--account", type=uuid.UUID, required=True)
p.add_argument("--role", choices=["contributor", "reviewer", "editor"], required=True)
p.add_argument("--remote", action="store_true")
p.add_argument("--reason")
a = p.parse_args()
if (
    a.remote
    and json.loads(Path(a.config).read_bytes()).get("vars", {}).get("NATIVE_STATE")
    == "active"
):
    if not a.reason:
        p.error("Include the reason for the appointment")
    print(
        json.dumps(
            call(
                a.config,
                "role",
                {"account": str(a.account), "role": a.role, "reason": a.reason},
            )
        )
    )
    raise SystemExit(0)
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
