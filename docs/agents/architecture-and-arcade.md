# Playbook: Pure-Alien Architecture Boundaries & ARCADE Scoring

## 1. Three-Step Guardrail Loop

Run `tools/arcade_alien.py` (`arcade-agent v0.7.0` with native `.aln` S-expression AST parsing) around every structural edit:

```bash
# 1. Before creating a module or struct: check where it belongs
python3 tools/arcade_alien.py propose --intent "<feature description>"

# 2. Before adding (import world.<target>) in a .aln module: verify allow/forbid & layer order
python3 tools/arcade_alien.py preview --from <caller-component> --to <callee-component>

# 3. After writing code: enforce 0 errors, 0 warnings, 100% coverage & Balanced Score >= 0.85
make check-arch
```

## 2. Preserving `BalancedArchitectureScore >= 0.85`

`BalancedArchitectureScore = 0.50 * cohesion_family + 0.35 * PrincipleAlignmentScore + 0.15 * SmellDiscipline`.

- **Keep ports narrow (Ousterhout Deep Modules):** Expose 1–2 cohesive facade functions across `world.*` module boundaries rather than referencing 10+ internal structs from upstream callers. Narrow cross-module edges keep `RCI` and `TurboMQ` above `0.81` and `InterConnectivity` below `0.02`.
- **Static Purity:** Every module in `src/world/*.aln` MUST compile under `--check-only --caps none --strict-types`.
- **Respect `max_component_entities: 20`:** When an `.aln` module approaches 20 structs/functions, split cohesive sub-responsibilities cleanly and register the new component in `architecture.spec.json`.
