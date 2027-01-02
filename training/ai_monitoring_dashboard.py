#!/usr/bin/env python3
"""Generate a data-backed PICTALE AI monitoring JSON and static HTML dashboard."""
from __future__ import annotations
import argparse, html, json
from datetime import datetime, timezone
from pathlib import Path

def load_report(spec: str) -> dict:
    if "=" not in spec:
        raise ValueError("Reports must use LABEL=PATH.")
    label, raw_path = spec.split("=", 1)
    if not label.strip():
        raise ValueError("Report label cannot be empty.")
    path = Path(raw_path)
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError(f"Report {path} must contain a JSON object.")
    return {"label": label.strip(), "path": str(path), "report": payload}

def summarize(items: list[dict]) -> dict:
    rows = []
    for item in items:
        data = item["report"]
        latency = data.get("latency_ms", {})
        parity = data.get("parity", {})
        rows.append({
            "label": item["label"], "path": item["path"],
            "status": data.get("status", data.get("acceptance_status", "not-reported")),
            "model_id": data.get("model_id", data.get("model", {}).get("id") if isinstance(data.get("model"), dict) else None),
            "version": data.get("model_version", data.get("version")),
            "provider": data.get("provider", "not-reported"),
            "mean_latency_ms": latency.get("mean"),
            "p95_latency_ms": latency.get("p95"),
            "throughput": data.get("throughput_inferences_per_second"),
            "mean_iou": data.get("mean_iou", data.get("foreground_macro_iou")),
            "mean_dice": data.get("mean_dice", data.get("foreground_macro_dice")),
            "model_size_bytes": data.get("model_size_bytes", data.get("quantized_size_bytes")),
            "quantization_mae": parity.get("mean_absolute_error"),
        })
    return {"schema_version": 1, "generated_at_utc": datetime.now(timezone.utc).isoformat(), "report_count": len(rows), "reports": rows,
            "notice": "Only supplied report values are displayed. Missing metrics are not inferred. Synthetic metrics do not establish real-world performance."}

def render_html(data: dict) -> str:
    columns = ["label", "status", "model_id", "version", "provider", "mean_latency_ms", "p95_latency_ms", "throughput", "mean_iou", "mean_dice", "model_size_bytes", "quantization_mae"]
    head = "".join("<th>" + html.escape(col) + "</th>" for col in columns)
    body = []
    for row in data["reports"]:
        cells = "".join("<td>" + html.escape("—" if row.get(col) is None else str(row[col])) + "</td>" for col in columns)
        body.append("<tr>" + cells + "</tr>")
    return """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PICTALE AI Monitoring</title><style>body{font:14px system-ui;margin:2rem;background:#111827;color:#e5e7eb}h1{color:#c4b5fd}p{color:#cbd5e1}.wrap{overflow:auto}table{border-collapse:collapse;width:100%;background:#1f2937}th,td{padding:10px;border:1px solid #374151;text-align:left;white-space:nowrap}th{background:#312e81}small{color:#a5b4fc}</style><h1>PICTALE AI Monitoring</h1><p>Generated """ + html.escape(data["generated_at_utc"]) + """ · """ + str(data["report_count"]) + """ reports</p><div class="wrap"><table><thead><tr>""" + head + """</tr></thead><tbody>""" + "".join(body) + """</tbody></table></div><p><small>""" + html.escape(data["notice"]) + """</small></p></html>"""

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", action="append", default=[], metavar="LABEL=PATH")
    parser.add_argument("--json-output", type=Path, default=Path("artifacts/ai-monitoring.json"))
    parser.add_argument("--html-output", type=Path, default=Path("artifacts/ai-monitoring.html"))
    args = parser.parse_args()
    if not args.report:
        parser.error("Provide at least one --report LABEL=PATH.")
    data = summarize([load_report(spec) for spec in args.report])
    for path, content in ((args.json_output, json.dumps(data, indent=2) + "\n"), (args.html_output, render_html(data))):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    print(json.dumps({"status": "generated", "report_count": data["report_count"], "json": str(args.json_output), "html": str(args.html_output)}, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
