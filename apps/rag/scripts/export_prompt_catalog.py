"""Generate the prompt catalog that PHLPost's data export ships (ADM-6).

The catalog is every system prompt the RAG service sends to a model, plus every named
prompt constant. Sites are found by walking the AST of every module in `app/`, not by name,
so a prompt added under any name (or inline in a function) is included:

  * a dict message `{"role": "system", "content": ...}`
  * a LangChain template tuple `("system", ...)`

The content expression is resolved to text. Module constants, local variables, string
concatenation, f-strings, `"\\n".join([...])` builders, and calls to same-module builder
functions are followed. Parts that depend on runtime data are kept as `{placeholders}`
and the entry is marked `dynamic`. A construct that can't be followed is kept as a
placeholder too, so a reviewer sees it; it is never dropped.

Nothing is imported, so no model dependency loads. Usage:

    python scripts/export_prompt_catalog.py          # regenerate
    python scripts/export_prompt_catalog.py --check  # fail if the committed file is stale
"""

from __future__ import annotations

import ast
import json
import pathlib
import sys
from dataclasses import dataclass

RAG_ROOT = pathlib.Path(__file__).resolve().parents[1]
OUTPUT = RAG_ROOT.parents[1] / "apps/backend/src/modules/v1/exports/prompt-catalog.generated.ts"


@dataclass
class Module:
    path: pathlib.Path
    rel: str
    tree: ast.Module
    constants: dict[str, ast.expr]
    functions: dict[str, ast.FunctionDef]


@dataclass
class Entry:
    module: str
    name: str
    line: int
    kind: str  # system_prompt | prompt | version
    value: str
    dynamic: bool


def load_modules() -> list[Module]:
    modules = []
    for path in sorted((RAG_ROOT / "app").glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        constants: dict[str, ast.expr] = {}
        functions: dict[str, ast.FunctionDef] = {}
        for node in tree.body:
            if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                constants[node.targets[0].id] = node.value
            if isinstance(node, ast.FunctionDef):
                functions[node.name] = node
        modules.append(Module(path, f"app/{path.name}", tree, constants, functions))
    return modules


def _assigned_value(scope: ast.AST, name: str) -> ast.expr | None:
    """Value of the last plain assignment to `name` directly inside `scope` (not nested functions)."""
    found: ast.Assign | None = None
    stack = list(ast.iter_child_nodes(scope))
    while stack:
        node = stack.pop()
        if isinstance(node, (*FUNCTION_NODES, ast.Lambda)):
            continue
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == name for t in node.targets):
            if found is None or node.lineno > found.lineno:
                found = node
        stack.extend(ast.iter_child_nodes(node))
    return found.value if found else None


class Resolver:
    def __init__(self, module: Module, modules_by_name: dict[str, Module]):
        self.module = module
        self.modules_by_name = modules_by_name
        self._active: set[str] = set()

    def text(self, expr: ast.expr, scope: ast.AST | None, module: Module | None = None) -> tuple[str, bool]:
        module = module or self.module
        if isinstance(expr, ast.Constant) and isinstance(expr.value, str):
            return expr.value, False
        if isinstance(expr, ast.JoinedStr):
            parts, dynamic = [], False
            for value in expr.values:
                if isinstance(value, ast.Constant):
                    parts.append(str(value.value))
                else:
                    parts.append("{" + ast.unparse(value.value) + "}")
                    dynamic = True
            return "".join(parts), dynamic
        if isinstance(expr, ast.BinOp) and isinstance(expr.op, ast.Add):
            left, ld = self.text(expr.left, scope, module)
            right, rd = self.text(expr.right, scope, module)
            return left + right, ld or rd
        if isinstance(expr, ast.Name):
            return self._name(expr.id, scope, module)
        if isinstance(expr, ast.Call):
            return self._call(expr, scope, module)
        return "{" + ast.unparse(expr) + "}", True

    def _name(self, name: str, scope: ast.AST | None, module: Module) -> tuple[str, bool]:
        key = f"{module.rel}:{name}:{id(scope)}"
        if key in self._active:
            return "{" + name + "}", True
        self._active.add(key)
        try:
            value = _assigned_value(scope, name) if scope is not None else None
            if value is not None:
                return self.text(value, scope, module)
            if name in module.constants:
                return self.text(module.constants[name], None, module)
            return "{" + name + "}", True  # a parameter or runtime value
        finally:
            self._active.discard(key)

    def _call(self, call: ast.Call, scope: ast.AST | None, module: Module) -> tuple[str, bool]:
        func = call.func
        if isinstance(func, ast.Attribute) and func.attr == "join" and isinstance(func.value, ast.Constant):
            separator = str(func.value.value)
            if not call.args:
                return "{" + ast.unparse(call) + "}", True
            return self._join(call.args[0], separator, scope, module)
        if isinstance(func, ast.Attribute) and func.attr == "format":
            # "text {n}".format(...): keep the template, placeholders included. Filled at runtime.
            text, _ = self.text(func.value, scope, module)
            return text, True
        if isinstance(func, ast.Name) and func.id in module.functions:
            return self._function(module.functions[func.id], module)
        return "{" + ast.unparse(call) + "}", True

    def _join(self, arg: ast.expr, separator: str, scope: ast.AST | None, module: Module) -> tuple[str, bool]:
        if isinstance(arg, ast.Name):
            value = _assigned_value(scope, arg.id) if scope is not None else None
            if value is not None and not isinstance(value, (ast.List, ast.Tuple)):
                return self.text(value, scope, module)
            return "{" + arg.id + "}", True  # a list built at runtime
        if isinstance(arg, ast.List | ast.Tuple):
            parts, dynamic = [], False
            for element in arg.elts:
                if isinstance(element, ast.Starred):
                    parts.append("{" + ast.unparse(element.value) + "}")
                    dynamic = True
                else:
                    text, is_dynamic = self.text(element, scope, module)
                    parts.append(text)
                    dynamic = dynamic or is_dynamic
            return separator.join(parts), dynamic
        return "{" + ast.unparse(arg) + "}", True

    def _function(self, function: ast.FunctionDef, module: Module) -> tuple[str, bool]:
        returns = [node for node in ast.walk(function) if isinstance(node, ast.Return) and node.value is not None]
        if len(returns) != 1:
            return "{" + function.name + "(...)}", True
        return self.text(returns[0].value, function, module)


def _is_system_message(node: ast.AST) -> ast.expr | None:
    if isinstance(node, ast.Dict):
        keys = {k.value: v for k, v in zip(node.keys, node.values) if isinstance(k, ast.Constant)}
        role = keys.get("role")
        if isinstance(role, ast.Constant) and role.value == "system" and "content" in keys:
            return keys["content"]
    if isinstance(node, ast.Tuple) and len(node.elts) == 2:
        first, second = node.elts
        if isinstance(first, ast.Constant) and first.value == "system":
            return second
    return None


FUNCTION_NODES = (ast.FunctionDef, ast.AsyncFunctionDef)


def _enclosing_functions(tree: ast.Module) -> dict[int, ast.AST]:
    """Maps each node id to its enclosing function (or the module)."""
    owner: dict[int, ast.AST] = {}

    def visit(node: ast.AST, scope: ast.AST) -> None:
        for child in ast.iter_child_nodes(node):
            child_scope = child if isinstance(child, FUNCTION_NODES) else scope
            owner[id(child)] = child_scope
            visit(child, child_scope)

    visit(tree, tree)
    return owner


def extract() -> list[Entry]:
    modules = load_modules()
    by_name = {m.rel: m for m in modules}
    entries: list[Entry] = []
    covered_constants: set[tuple[str, str]] = set()

    for module in modules:
        resolver = Resolver(module, by_name)
        owners = _enclosing_functions(module.tree)
        for node in ast.walk(module.tree):
            content = _is_system_message(node)
            if content is None:
                continue
            scope = owners.get(id(node), module.tree)
            # Every module constant the site uses is covered by the site, so it is not listed twice.
            used = {n.id for n in ast.walk(content) if isinstance(n, ast.Name) and n.id in module.constants}
            covered_constants.update((module.rel, n) for n in used)
            if isinstance(content, ast.Name) and content.id in module.constants and _assigned_value(scope, content.id) is None:
                name = content.id
            elif isinstance(scope, FUNCTION_NODES):
                name = scope.name
            else:
                name = "<module>"
            value, dynamic = resolver.text(content, scope if scope is not module.tree else None)
            entries.append(Entry(module.rel, name, node.lineno, "system_prompt", value, dynamic))

    for module in modules:
        for name, value in module.constants.items():
            if (module.rel, name) in covered_constants:
                continue
            line = value.lineno
            if name.endswith("_VERSION"):
                text, dynamic = Resolver(module, by_name).text(value, None)
                entries.append(Entry(module.rel, name, line, "version", text, dynamic))
            elif "PROMPT" in name:
                text, dynamic = Resolver(module, by_name).text(value, None)
                entries.append(Entry(module.rel, name, line, "prompt", text, dynamic))

    # Sorted by name, not line, so unrelated edits that only shift lines keep the file stable.
    entries.sort(key=lambda e: (e.module, e.name, e.kind, e.value))
    return entries


def _as_dict(entry: Entry) -> dict[str, object]:
    return {
        "module": entry.module,
        "name": entry.name,
        "kind": entry.kind,
        "value": entry.value,
        "dynamic": entry.dynamic,
    }


def render(entries: list[Entry]) -> str:
    body = json.dumps([_as_dict(e) for e in entries], ensure_ascii=False, indent=2)
    return (
        "// prettier-ignore\n"
        "// GENERATED by apps/rag/scripts/export_prompt_catalog.py. Do not edit.\n"
        "// ADM-6: every system prompt the RAG service sends to a model, plus named prompt constants.\n"
        f"export const PROMPT_CATALOG = {body} as const\n"
    )


def main(argv: list[str]) -> int:
    rendered = render(extract())
    if "--check" in argv:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != rendered:
            print(f"{OUTPUT} is stale; run scripts/export_prompt_catalog.py", file=sys.stderr)
            return 1
        return 0
    OUTPUT.write_text(rendered, encoding="utf-8")
    print(f"wrote {OUTPUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
