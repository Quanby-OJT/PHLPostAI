"""Local GlotLID checks for the end-to-end eval (group 5). Nothing leaves this machine except the one model download.

Setup (once, in the project's environment):
    uv pip install fasttext-predict huggingface_hub
Commands:
    python scripts/e2e_langid.py map-check                # known samples -> observed labels; run this FIRST and read it
    python scripts/e2e_langid.py replies --runs <runs>    # question and reply language of every answer -> <runs>/judging/langcheck.json
    python scripts/e2e_langid.py dataset --out <folder>   # flags questions and chunks whose language differs from their label
Add --model-path <model.bin> to use a file you already have; otherwise cis-lmu/glotlid model_v4.bin (GlotLID v4) is downloaded
(large, check the size on the model page). If fasttext-predict cannot load it:
    uv pip uninstall fasttext-predict; uv pip install fasttext-turbo
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from retrieval_eval.common import DATA_DIR, load_json  # noqa: E402
from retrieval_eval.e2e_judge import collect_chat_records  # noqa: E402
from retrieval_eval.langid import (GlotLID, check_records, dataset_flags, dataset_report, load_config,  # noqa: E402
                                   mapping_check, mapping_report)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=["map-check", "replies", "dataset"])
    p.add_argument("--runs", type=Path)
    p.add_argument("--judging", type=Path, default=None)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--model-path", type=Path, default=None)
    p.add_argument("--revision", default=None, help="model revision to download (recorded in every output)")
    p.add_argument("--questions", type=Path, default=DATA_DIR / "e2e" / "questions.json")
    p.add_argument("--chunks", type=Path, default=DATA_DIR / "v2" / "chunks.json")
    a = p.parse_args(argv)
    cfg = load_config()
    try:
        g = GlotLID(a.model_path, cfg, a.revision)
    except ImportError as e:
        print("STOP: missing package:", e, "\n  install with: uv pip install fasttext-predict huggingface_hub")
        return 1
    info = {"model": cfg.model, "revision": g.resolved_revision, "path": Path(g.model_path).name, "config_hash": cfg.config_hash[:12]}
    if a.cmd == "map-check":
        res = mapping_check(g, cfg)
        out = a.out or DATA_DIR / "langid"
        out.mkdir(parents=True, exist_ok=True)
        (out / "observed-labels.json").write_text(json.dumps({"model": info, **res}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (out / "observed-labels.md").write_text(mapping_report(res, info), encoding="utf-8")
        print(mapping_report(res, info))
        return 0 if res["ok"] else 2
    if a.cmd == "replies":
        if not a.runs:
            p.error("replies needs --runs")
        judging = a.judging or a.runs / "judging"
        checks = check_records(g, collect_chat_records(a.runs), cfg)
        judging.mkdir(parents=True, exist_ok=True)
        (judging / "langcheck.json").write_text(json.dumps({"model": info, "config_hash": cfg.config_hash, "records": checks},
                                                          indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        flagged = sum(1 for c in checks.values() if c["reply"]["flag"])
        print(f"{len(checks)} records checked, {flagged} flagged for review -> {judging / 'langcheck.json'}")
        return 0
    res = dataset_flags(g, load_json(a.questions), load_json(a.chunks), cfg)
    out = a.out or Path("reports") / "langid-dataset"
    out.mkdir(parents=True, exist_ok=True)
    (out / "flags.json").write_text(json.dumps({"model": info, **res}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "flags.md").write_text(dataset_report(res, info), encoding="utf-8")
    print(f"{len(res['flagged'])} item(s) flagged -> {out / 'flags.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
