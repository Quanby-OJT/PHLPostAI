"""The backend's prompt catalog (ADM-6) must hold every system prompt the RAG service sends."""

import ast
import importlib.util
import pathlib
import sys

RAG = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = RAG / "scripts" / "export_prompt_catalog.py"


def _load():
    spec = importlib.util.spec_from_file_location("export_prompt_catalog", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    # Registered before execution: dataclasses look the module up by name while it is defined.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _entries():
    return _load().extract()


def _find(entries, module, name):
    matches = [e for e in entries if e.module == module and e.name == name]
    assert len(matches) == 1, f"expected one entry for {module}:{name}, found {len(matches)}"
    return matches[0]


def _system_message_nodes(tree):
    """Independent scan (not the extractor's): dict messages and system role tuples."""
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Dict):
            keys = {
                k.value: v
                for k, v in zip(node.keys, node.values, strict=True)
                if isinstance(k, ast.Constant)
            }
            role = keys.get("role")
            if isinstance(role, ast.Constant) and role.value == "system" and "content" in keys:
                found.append(node.lineno)
        if isinstance(node, ast.Tuple) and len(node.elts) == 2:
            first = node.elts[0]
            if isinstance(first, ast.Constant) and first.value == "system":
                found.append(node.lineno)
    return found


def test_generated_prompt_catalog_is_current():
    catalog = _load()
    assert catalog.main(["--check"]) == 0, "run: python scripts/export_prompt_catalog.py"


def test_every_system_message_in_the_rag_service_is_exported():
    entries = _entries()
    for path in sorted((RAG / "app").glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        exported_lines = {
            e.line for e in entries if e.module == f"app/{path.name}" and e.kind == "system_prompt"
        }
        for line in _system_message_nodes(tree):
            assert line in exported_lines, (
                f"{path.name}:{line} sends a system prompt that the catalog does not export"
            )


def test_vision_screenshot_prompt_is_exported_verbatim():
    source = (RAG / "app" / "scam_screenshot.py").read_text(encoding="utf-8")
    tree = ast.parse(source)
    value = next(
        ast.literal_eval(node.value)
        for node in tree.body
        if isinstance(node, ast.Assign)
        and any(isinstance(t, ast.Name) and t.id == "_VISION_SYSTEM" for t in node.targets)
    )
    entry = _find(_entries(), "app/scam_screenshot.py", "_VISION_SYSTEM")
    assert entry.kind == "system_prompt"
    assert entry.value == value


def test_scam_assessment_prompt_is_exported_with_all_of_its_text():
    source = (RAG / "app" / "scam_assessment.py").read_text(encoding="utf-8")
    tree = ast.parse(source)
    assessment = next(
        n
        for n in ast.walk(tree)
        if isinstance(n, ast.AsyncFunctionDef) and n.name == "assess_submission"
    )
    assign = next(
        n
        for n in ast.walk(assessment)
        if isinstance(n, ast.Assign)
        and any(isinstance(t, ast.Name) and t.id == "system" for t in n.targets)
    )
    literal_parts = [
        c.value.strip()
        for c in ast.walk(assign.value)
        if isinstance(c, ast.Constant) and isinstance(c.value, str)
    ]
    literal_parts = [p for p in literal_parts if p]
    assert literal_parts, "the scam assessment prompt has no literal text to check"

    entry = _find(_entries(), "app/scam_assessment.py", "assess_submission")
    assert entry.kind == "system_prompt"
    for part in literal_parts:
        assert part in entry.value, (
            f"scam assessment prompt text missing from the export: {part[:60]!r}"
        )
    # The submission is data filled in at runtime, so the entry must say so.
    assert entry.dynamic is True


def test_prompts_built_from_runtime_data_keep_their_placeholders():
    entries = _entries()
    classify = _find(entries, "app/classification.py", "classify_text")
    assert "{lines}" in classify.value and classify.dynamic is True
    rate = _find(entries, "app/rate_extraction.py", "extract_rate_query")
    assert "{service_lines}" in rate.value and "{zone_lines}" in rate.value and rate.dynamic is True


def test_named_prompt_constants_are_exported():
    names = {e.name for e in _entries()}
    for expected in [
        "_SYSTEM_PROMPT",
        "_GROUNDED_SYSTEM_PROMPT",
        "_GRADE_SYSTEM_PROMPT",
        "_CAPTION_SYSTEM_PROMPT",
        "_VISION_SYSTEM",
    ]:
        if expected == "_SYSTEM_PROMPT":
            continue  # used inside build_grounded_prompt; exported through that site
        assert expected in names, f"{expected} is not exported"


def test_catalog_does_not_depend_on_line_numbers() -> None:
    """Editing unrelated code only shifts lines; it must not make the committed catalog stale."""
    module = _load()
    entries = module.extract()
    shifted = [type(e)(**{**e.__dict__, "line": e.line + 100}) for e in entries]
    assert module.render(shifted) == module.render(entries)
    assert '"line"' not in module.render(entries)
