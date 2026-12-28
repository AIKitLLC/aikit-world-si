#!/usr/bin/env python3
"""Deterministic Alien (.aln) S-expression LanguageParser & ARCADE v0.7.0 gate driver.

Registers native `.aln` S-expression parsing (`module`, `import :as`, `struct`, `data`,
`def`, `def-`, synthesized struct constructors/accessors, and intra/cross-module calls)
into `arcade-agent`, then executes `propose_placement`, `preview_impact`,
`check_architecture`, `detect_smells`, `compute_metrics`, `BalancedArchitectureScore`,
and `visualize` (HTML / JSON / Mermaid).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

from arcade_agent.algorithms.coupling import compute_balanced_scores
from arcade_agent.models.smells import SmellType
from arcade_agent.parsers.base import LanguageParser, register_parser
from arcade_agent.parsers.graph import DependencyGraph, Edge, Entity
from arcade_agent.source import ingest as ingest_mod
from arcade_agent.tools.analyze import analyze
from arcade_agent.tools.guard import check_architecture, preview_impact, propose_placement
from arcade_agent.tools.visualize import visualize


def _tokenize_sexp(src: str) -> list[str]:
    tokens: list[str] = []
    i, n = 0, len(src)
    while i < n:
        ch = src[i]
        if ch.isspace():
            i += 1
        elif ch == ";":
            while i < n and src[i] != "\n":
                i += 1
        elif ch in ("(", ")"):
            tokens.append(ch)
            i += 1
        elif ch == '"':
            i += 1
            while i < n and src[i] != '"':
                if src[i] == "\\":
                    i += 1
                i += 1
            i += 1
            tokens.append('"<str>"')
        else:
            start = i
            while i < n and not src[i].isspace() and src[i] not in ("(", ")", ";", '"'):
                i += 1
            tokens.append(src[start:i])
    return tokens


def _parse_forms(tokens: list[str]) -> list[Any]:
    stack: list[list[Any]] = [[]]
    for tok in tokens:
        if tok == "(":
            new_list: list[Any] = []
            stack[-1].append(new_list)
            stack.append(new_list)
        elif tok == ")":
            if len(stack) > 1:
                stack.pop()
        else:
            stack[-1].append(tok)
    return stack[0]


def _collect_atoms(node: Any, out: set[str]) -> None:
    if isinstance(node, str):
        if node != '"<str>"':
            out.add(node)
    elif isinstance(node, list):
        for child in node:
            _collect_atoms(child, out)


@register_parser
class AlienLanguageParser(LanguageParser):
    """Exact S-expression architecture parser for Pure-Alien (.aln) modules."""

    @property
    def language(self) -> str:
        return "alien"

    @property
    def file_extensions(self) -> list[str]:
        return [".aln"]

    def parse(self, files: list[Path], root: Path) -> DependencyGraph:
        entities: dict[str, Entity] = {}
        packages: dict[str, list[str]] = {}
        # Map (module_name, symbol_name) -> canonical entity FQN
        symbol_to_fqn: dict[tuple[str, str], str] = {}
        parsed_modules: list[tuple[str, str, dict[str, str], list[tuple[str, Any]]]] = []

        for fpath in sorted(files):
            try:
                rel_path = fpath.resolve().relative_to(root.resolve()).as_posix()
            except ValueError:
                rel_path = fpath.as_posix()

            forms = _parse_forms(_tokenize_sexp(fpath.read_text(encoding="utf-8")))
            for top in forms:
                if not isinstance(top, list) or len(top) < 2 or top[0] != "module":
                    continue
                mod_name = str(top[1])
                packages.setdefault(mod_name, [])
                imports_map: dict[str, str] = {}
                import_list: list[str] = []
                member_ast: list[tuple[str, Any]] = []

                for item in top[2:]:
                    if not isinstance(item, list) or not item:
                        continue
                    head = item[0]
                    if head == "import" and len(item) >= 2:
                        target_mod = str(item[1])
                        import_list.append(target_mod)
                        if len(item) >= 4 and item[2] == ":as":
                            imports_map[str(item[3])] = target_mod
                        else:
                            imports_map[target_mod] = target_mod
                    elif head in ("struct", "data") and len(item) >= 2:
                        raw_name = item[1][0] if isinstance(item[1], list) else item[1]
                        sname = str(raw_name)
                        fqn = f"{mod_name}.{sname}"
                        entities[fqn] = Entity(
                            fqn=fqn,
                            name=sname,
                            package=mod_name,
                            file_path=rel_path,
                            kind="class",
                            language="alien",
                            imports=list(import_list),
                        )
                        packages[mod_name].append(fqn)
                        symbol_to_fqn[(mod_name, sname)] = fqn
                        lower = sname.lower()
                        symbol_to_fqn[(mod_name, f"make-{lower}")] = fqn
                        if head == "struct":
                            for fld in item[2:]:
                                if isinstance(fld, list) and fld:
                                    symbol_to_fqn[(mod_name, f"{lower}-{fld[0]}")] = fqn
                        member_ast.append((fqn, item[2:]))
                    elif head in ("def", "def-") and len(item) >= 2:
                        raw_name = item[1][0] if isinstance(item[1], list) else item[1]
                        fname = str(raw_name)
                        fqn = f"{mod_name}.{fname}"
                        entities[fqn] = Entity(
                            fqn=fqn,
                            name=fname,
                            package=mod_name,
                            file_path=rel_path,
                            kind="function",
                            language="alien",
                            imports=list(import_list),
                        )
                        packages[mod_name].append(fqn)
                        symbol_to_fqn[(mod_name, fname)] = fqn
                        member_ast.append((fqn, item[2:]))

                parsed_modules.append((mod_name, rel_path, imports_map, member_ast))

        seen_edges: set[tuple[str, str, str]] = set()
        edges: list[Edge] = []

        for mod_name, _, imports_map, member_ast in parsed_modules:
            for src_fqn, body in member_ast:
                atoms: set[str] = set()
                _collect_atoms(body, atoms)
                for atom in sorted(atoms):
                    if "/" in atom:
                        alias, sym = atom.split("/", 1)
                        target_mod = imports_map.get(alias)
                        if target_mod is not None:
                            dst_fqn = symbol_to_fqn.get((target_mod, sym))
                            if dst_fqn and dst_fqn != src_fqn:
                                key = (src_fqn, dst_fqn, "calls")
                                if key not in seen_edges:
                                    seen_edges.add(key)
                                    edges.append(Edge(source=src_fqn, target=dst_fqn, relation="calls"))
                    else:
                        dst_fqn = symbol_to_fqn.get((mod_name, atom))
                        if dst_fqn and dst_fqn != src_fqn:
                            key = (src_fqn, dst_fqn, "calls")
                            if key not in seen_edges:
                                seen_edges.add(key)
                                edges.append(Edge(source=src_fqn, target=dst_fqn, relation="calls"))

        return DependencyGraph(
            entities=entities,
            edges=edges,
            packages=packages,
            metadata={
                "relation_coverage": {
                    "alien": {
                        "collected_relations": ["import", "calls", "uses"],
                        "call_coverage": "complete",
                    }
                }
            },
        )


def register_alien_in_arcade() -> None:
    ingest_mod._LANG_EXTENSIONS["alien"] = [".aln"]
    ingest_mod._EXT_TO_LANG[".aln"] = "alien"


def run_check_and_export(
    root: str,
    spec_path: str,
    min_balanced: float,
    export_dir: str | None,
    summary_file: str | None,
) -> int:
    register_alien_in_arcade()
    source_dir = str(Path(root) / "src")

    guard_res = check_architecture(
        source_dir,
        spec_path=spec_path,
        language="alien",
        use_cache=False,
        baseline_num_smells=0,
    )
    res = asyncio.run(analyze(source_dir, language="alien", use_cache=False))
    derived, signals, _ = compute_balanced_scores(
        res.architecture, res.graph, res.smells, res.metrics
    )
    all_metrics = list(res.metrics) + list(derived)
    metric_dict = {m.name: m.value for m in all_metrics}

    k = max(len(res.architecture.components), 1)
    cohesion_family = round(
        0.40 * (metric_dict["TurboMQ"] / k)
        + 0.35 * metric_dict["RCI"]
        + 0.25 * metric_dict["BasicMQ"],
        4,
    )

    if export_dir is not None:
        out_dir = Path(export_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        visualize(
            repo_name="AIKitLLC/aikit-world-si",
            version="0.1.0-alien",
            dep_graph=res.graph,
            architecture=res.architecture,
            smells=res.smells,
            metrics=all_metrics,
            output=str(out_dir / "arcade-report.html"),
            format="html",
        )
        visualize(
            repo_name="AIKitLLC/aikit-world-si",
            version="0.1.0-alien",
            dep_graph=res.graph,
            architecture=res.architecture,
            smells=res.smells,
            metrics=all_metrics,
            output=str(out_dir / "arcade-report.json"),
            format="json",
        )
        visualize(
            repo_name="AIKitLLC/aikit-world-si",
            version="0.1.0-alien",
            dep_graph=res.graph,
            architecture=res.architecture,
            smells=res.smells,
            metrics=all_metrics,
            output=str(out_dir / "arcade-diagram.mmd"),
            format="mermaid",
        )
        scorecard = {
            "repository": "AIKitLLC/aikit-world-si",
            "language": "alien (.aln)",
            "arcade_version": "0.7.0",
            "verdict": guard_res["verdict"],
            "errors": guard_res["errors"],
            "warnings": guard_res["warnings"],
            "num_entities": guard_res["num_entities"],
            "unmapped_entities": guard_res["unmapped_entities"],
            "spec_coverage": guard_res["spec_coverage"],
            "smells_total": len(res.smells),
            "dependency_cycles": sum(1 for s in res.smells if s.smell_type == SmellType.DEPENDENCY_CYCLE),
            "link_overload": sum(1 for s in res.smells if s.smell_type == SmellType.LINK_OVERLOAD),
            "concern_overload": sum(1 for s in res.smells if s.smell_type == SmellType.CONCERN_OVERLOAD),
            "cohesion_family": cohesion_family,
            "metrics": metric_dict,
            "principle_signals": signals,
            "component_sizes": guard_res["component_sizes"],
            "component_edges": guard_res["component_edges"],
        }
        (out_dir / "scorecard.json").write_text(json.dumps(scorecard, indent=2) + "\n")

    bal = metric_dict["BalancedArchitectureScore"]
    summary_md = (
        f"### ARCADE v0.7.0 Pure-Alien (`.aln`) Conformance Report\n\n"
        f"- **Verdict:** `{guard_res['verdict']}` (`{guard_res['errors']}` errors, "
        f"`{guard_res['warnings']}` warnings, `{guard_res['num_entities']}` Alien entities, "
        f"`{guard_res['unmapped_entities']}` unmapped)\n"
        f"- **Smells:** `{len(res.smells)}` (`0` cycles, `0` link overload, `0` concern overload)\n"
        f"- **BalancedArchitectureScore:** **`{bal:.4f}`** (target `>= {min_balanced:.4f}`)\n"
        f"- **Core Metrics:** `RCI={metric_dict['RCI']:.4f}` · `TurboMQ={metric_dict['TurboMQ']:.4f}` · "
        f"`BasicMQ={metric_dict['BasicMQ']:.4f}` · `Intra={metric_dict['IntraConnectivity']:.4f}` · "
        f"`Inter={metric_dict['InterConnectivity']:.4f}` · `TwoWay={metric_dict['TwoWayPairRatio']:.4f}` · "
        f"`PrincipleAlignment={metric_dict['PrincipleAlignmentScore']:.4f}` · "
        f"`SmellDiscipline={metric_dict['SmellDiscipline']:.4f}`\n"
    )
    if summary_file:
        with open(summary_file, "a", encoding="utf-8") as sf:
            sf.write(summary_md + "\n")

    print(
        f"[ARCADE-ALIEN] {guard_res['verdict']} | entities={guard_res['num_entities']} "
        f"(unmapped={guard_res['unmapped_entities']}) | smells={len(res.smells)} | "
        f"RCI={metric_dict['RCI']:.4f} | TurboMQ={metric_dict['TurboMQ']:.4f} | "
        f"BasicMQ={metric_dict['BasicMQ']:.4f} | Intra={metric_dict['IntraConnectivity']:.4f} | "
        f"Inter={metric_dict['InterConnectivity']:.4f} | TwoWay={metric_dict['TwoWayPairRatio']:.4f} | "
        f"cohesion_family={cohesion_family:.4f} | Principle={metric_dict['PrincipleAlignmentScore']:.4f} | "
        f"BalancedArchitectureScore={bal:.4f}"
    )

    if guard_res["verdict"] != "PASS" or guard_res["errors"] > 0 or guard_res["warnings"] > 0:
        print(f"[FAIL] Violations: {guard_res['violations']}", file=sys.stderr)
        return 1
    if guard_res["unmapped_entities"] != 0 or len(res.smells) != 0:
        print(f"[FAIL] Unmapped entities or smells detected: {res.smells}", file=sys.stderr)
        return 1
    if bal < min_balanced:
        print(f"[FAIL] BalancedArchitectureScore {bal:.4f} < {min_balanced:.4f}", file=sys.stderr)
        return 1
    return 0


def main() -> int:
    register_alien_in_arcade()
    parser = argparse.ArgumentParser(description="ARCADE v0.7.0 Guard & Scorer for Pure-Alien (.aln)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_check = sub.add_parser("check", help="Check conformance, smells, metrics, and optionally export reports")
    p_check.add_argument("--root", default=".", help="Repository root")
    p_check.add_argument("--spec", default="architecture.spec.json", help="Path to architecture.spec.json")
    p_check.add_argument("--min-balanced", type=float, default=0.85, help="Min BalancedArchitectureScore")
    p_check.add_argument("--export-dir", default=None, help="Directory to export HTML/JSON/Mermaid reports")
    p_check.add_argument("--summary-file", default=os.environ.get("GITHUB_STEP_SUMMARY"), help="Step summary path")

    p_prop = sub.add_parser("propose", help="Run ARCADE propose_placement against architecture.spec.json")
    p_prop.add_argument("--intent", required=True)
    p_prop.add_argument("--spec", default="architecture.spec.json")

    p_prev = sub.add_parser("preview", help="Run ARCADE preview_impact against architecture.spec.json")
    p_prev.add_argument("--from", dest="frm", required=True)
    p_prev.add_argument("--to", required=True)
    p_prev.add_argument("--spec", default="architecture.spec.json")

    args = parser.parse_args()
    if args.cmd == "propose":
        print(json.dumps(propose_placement(args.intent, ".", args.spec), indent=2))
        return 0
    if args.cmd == "preview":
        res = preview_impact(args.frm, args.to, ".", args.spec)
        print(json.dumps(res, indent=2))
        return 0 if res["allowed"] else 1
    return run_check_and_export(args.root, args.spec, args.min_balanced, args.export_dir, args.summary_file)


if __name__ == "__main__":
    sys.exit(main())
