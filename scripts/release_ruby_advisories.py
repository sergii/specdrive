"""Collect OSV advisory evidence for the actual installed Ruby dependency versions."""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

source, target = map(Path, sys.argv[1:])
packages = [p for p in json.loads(source.read_text())["ruby"] if p["name"] != "specdrive"]
if not packages:
    raise SystemExit("No installed Ruby dependencies")
rows = []
for p in packages:
    query = {"package": {"ecosystem": "RubyGems", "name": p["name"]}, "version": p["version"]}
    ids = {}
    seen_tokens = set()
    while True:
        request = urllib.request.Request(
            "https://api.osv.dev/v1/query",
            data=json.dumps(query).encode(),
            headers={"Content-Type": "application/json", "User-Agent": "SpecDrive release audit"},
        )
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.load(response)
        if not isinstance(payload, dict) or not set(payload).issubset({"vulns", "next_page_token"}):
            raise RuntimeError("Unexpected OSV response")
        for advisory in payload.get("vulns", []):
            ids[advisory["id"]] = advisory
        token = payload.get("next_page_token")
        if not token:
            break
        if token in seen_tokens:
            raise RuntimeError("OSV pagination repeated")
        seen_tokens.add(token)
        query["page_token"] = token
    rows.append({"name": p["name"], "version": p["version"], "advisories": sorted(ids.values(), key=lambda v: v["id"])})
report = {"source": "https://api.osv.dev/v1/query",
          "checked_at": datetime.now(timezone.utc).isoformat(),
          "scope": "Installed RubyGems versions; not bundled native libraries or other platforms",
          "packages": rows,
          "packages_with_findings": sum(bool(p["advisories"]) for p in rows)}
target.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps({"packages": len(rows), "packages_with_findings": report["packages_with_findings"],
                  "findings": [{"name": p["name"], "version": p["version"], "ids": [v["id"] for v in p["advisories"]]} for p in rows if p["advisories"]]}, indent=2))
