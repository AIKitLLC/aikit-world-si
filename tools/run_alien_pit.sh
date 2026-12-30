#!/usr/bin/env bash
# Portable Pure-Alien PITest (alien-pit v2.0.0) runner for aikit-world-si.
# Zero hardcoded user paths. Resolution order for alien-pit binary:
#   1) $ALIEN_PIT env var
#   2) `alien-pit` on $PATH
#   3) ./build/alien-pit
#   4) relative sibling ../alien-pit/build/alien-pit
# Subcommands:
#   build-pit [src-dir]           Compile alien-pit into build/alien-pit (leaves src-dir clean)
#   scan [dir] [--kinds K]        Scan src/world and wasm/ops (default: --kinds all)
#   equivalents [file-or-all]     Check provably equivalent mutants across Pure-Alien modules
#   schemata [file-or-all]        Verify Balanced BST schemata emission (rc=0) into build/pit-schemata
#   run <target.aln> [options]    Run parallel mutation testing on one .aln module
#   ci-fast [--kinds K]           Run scan + equivalents + schemata gate
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="${BUILD_DIR:-$REPO_ROOT/build}"

resolve_alien() {
  if [ -n "${ALIEN:-}" ] && [ -x "$ALIEN" ]; then
    printf '%s\n' "$ALIEN"
  elif command -v alien >/dev/null 2>&1; then
    command -v alien
  elif [ -x "$HOME/.alien/bin/alien" ]; then
    printf '%s\n' "$HOME/.alien/bin/alien"
  elif [ -x "$HOME/.cache/alien-src/build/alien" ]; then
    printf '%s\n' "$HOME/.cache/alien-src/build/alien"
  elif [ -x "$REPO_ROOT/../alien/build/alien" ]; then
    printf '%s\n' "$REPO_ROOT/../alien/build/alien"
  else
    printf ''
  fi
}

resolve_stdlib() {
  local alien_bin="$1"
  if [ -n "${ALIEN_STDLIB:-}" ] && [ -d "$ALIEN_STDLIB" ]; then
    printf '%s\n' "$ALIEN_STDLIB"
    return
  fi
  if [ -n "$alien_bin" ]; then
    local real d
    real="$(readlink -f "$alien_bin" 2>/dev/null || node -e 'const fs=require("fs"); console.log(fs.realpathSync(process.argv[1]))' "$alien_bin" 2>/dev/null || printf '%s' "$alien_bin")"
    d="$(dirname "$real")"
    if [ -d "$d/../lib" ]; then
      printf '%s\n' "$d/../lib"
      return
    fi
  fi
  for cand in "$HOME/.alien/current/lib" "$HOME/.alien/lib" "$HOME/.cache/alien-src/lib" "$REPO_ROOT/../alien/lib"; do
    if [ -d "$cand" ]; then
      printf '%s\n' "$cand"
      return
    fi
  done
  printf ''
}

resolve_alien_pit() {
  if [ -n "${ALIEN_PIT:-}" ] && [ -x "$ALIEN_PIT" ]; then
    printf '%s\n' "$ALIEN_PIT"
  elif command -v alien-pit >/dev/null 2>&1; then
    command -v alien-pit
  elif [ -x "$BUILD_DIR/alien-pit" ]; then
    printf '%s\n' "$BUILD_DIR/alien-pit"
  elif [ -x "$REPO_ROOT/../alien-pit/build/alien-pit" ]; then
    printf '%s\n' "$REPO_ROOT/../alien-pit/build/alien-pit"
  else
    printf ''
  fi
}

require_pit() {
  local pit
  pit="$(resolve_alien_pit)"
  if [ -z "$pit" ]; then
    echo "[ERROR] alien-pit binary not found. Set ALIEN_PIT=/path/to/alien-pit, put it on PATH, or run: $0 build-pit <alien-pit-dir>" >&2
    exit 1
  fi
  printf '%s\n' "$pit"
}

cmd_build_pit() {
  local src_dir="${1:-${ALIEN_PIT_SRC:-$REPO_ROOT/../alien-pit}}"
  local alien_bin stdlib
  alien_bin="$(resolve_alien)"
  stdlib="$(resolve_stdlib "$alien_bin")"
  if [ -z "$alien_bin" ]; then
    echo "[ERROR] alien compiler not found (set ALIEN=...)" >&2
    exit 1
  fi
  if [ ! -f "$src_dir/src/pit_cli.aln" ] || [ ! -f "$src_dir/lib/pit_core.aln" ]; then
    echo "[ERROR] alien-pit sources not found at: $src_dir (pass path as arg or set ALIEN_PIT_SRC)" >&2
    exit 1
  fi
  mkdir -p "$BUILD_DIR"
  local lib_args=(--lib-dir "$src_dir/lib" --lib-dir "$src_dir/src")
  if [ -n "$stdlib" ]; then
    lib_args+=(--lib-dir "$stdlib")
  fi
  "$alien_bin" -O2 "${lib_args[@]}" --file "$src_dir/src/pit_cli.aln" --link-exe "$BUILD_DIR/alien-pit"
  "$BUILD_DIR/alien-pit" version
}

cmd_scan() {
  local pit kinds="all" out_dir="$BUILD_DIR/pit-scans"
  local dirs=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --kinds) kinds="$2"; shift 2 ;;
      --kinds=*) kinds="${1#--kinds=}"; shift ;;
      --out-dir) out_dir="$2"; shift 2 ;;
      *) dirs+=("$1"); shift ;;
    esac
  done
  pit="$(require_pit)"
  mkdir -p "$out_dir"
  if [ "${#dirs[@]}" -eq 0 ]; then
    dirs=("src/world" "wasm/ops")
  fi
  (
    cd "$REPO_ROOT"
    for d in "${dirs[@]}"; do
      local tag
      tag="$(printf '%s' "$d" | tr '/' '_')"
      "$pit" scan "$d" --kinds "$kinds" --json > "$out_dir/scan_${tag}_${kinds}.json"
      echo "[PIT-SCAN] $d (--kinds $kinds) -> $out_dir/scan_${tag}_${kinds}.json"
    done
  )
}

cmd_equivalents() {
  local pit target="${1:-all}" kinds="all" out_dir="$BUILD_DIR/pit-scans"
  shift || true
  while [ $# -gt 0 ]; do
    case "$1" in
      --kinds) kinds="$2"; shift 2 ;;
      --kinds=*) kinds="${1#--kinds=}"; shift ;;
      --out-dir) out_dir="$2"; shift 2 ;;
      *) shift ;;
    esac
  done
  pit="$(require_pit)"
  mkdir -p "$out_dir"
  (
    cd "$REPO_ROOT"
    local files=()
    if [ "$target" = "all" ]; then
      for f in src/world/*.aln wasm/ops/*.aln; do
        [ -f "$f" ] && files+=("$f")
      done
    else
      files=("$target")
    fi
    for f in "${files[@]}"; do
      local base
      base="$(basename "$f" .aln)"
      "$pit" equivalents "$f" --kinds "$kinds" --json > "$out_dir/eq_${base}.json"
    done
    echo "[PIT-EQUIV] Checked ${#files[@]} module(s) (--kinds $kinds) -> $out_dir"
  )
}

cmd_schemata() {
  local pit target="${1:-all}" kinds="all" out_dir="$BUILD_DIR/pit-schemata"
  shift || true
  while [ $# -gt 0 ]; do
    case "$1" in
      --kinds) kinds="$2"; shift 2 ;;
      --kinds=*) kinds="${1#--kinds=}"; shift ;;
      --out-dir) out_dir="$2"; shift 2 ;;
      *) shift ;;
    esac
  done
  pit="$(require_pit)"
  mkdir -p "$out_dir"
  (
    cd "$REPO_ROOT"
    local files=()
    if [ "$target" = "all" ]; then
      for f in src/world/*.aln wasm/ops/*.aln; do
        [ -f "$f" ] && files+=("$f")
      done
    else
      files=("$target")
    fi
    local ok=0
    for f in "${files[@]}"; do
      local base
      base="$(basename "$f" .aln)"
      "$pit" schemata "$f" --kinds "$kinds" --out "$out_dir/sc_${base}.aln" >/dev/null
      ok=$((ok + 1))
    done
    echo "[PIT-SCHEMATA] Emitted $ok/${#files[@]} module(s) (--kinds $kinds) -> $out_dir"
  )
}

cmd_run() {
  if [ $# -lt 1 ]; then
    echo "Usage: $0 run <target.aln> [--kinds fast|standard|strong|all] [--jobs N|auto] [--timeout S] [--with-extra] [--json out.json] [--min-score BPS]" >&2
    exit 1
  fi
  local target="$1"; shift
  local kinds="fast" jobs="8" timeout_s="15" with_extra="1" json_out="" min_score="" opt_level="-O0"
  local extra_args=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --kinds) kinds="$2"; shift 2 ;;
      --kinds=*) kinds="${1#--kinds=}"; shift ;;
      --jobs) jobs="$2"; shift 2 ;;
      --jobs=*) jobs="${1#--jobs=}"; shift ;;
      --timeout) timeout_s="$2"; shift 2 ;;
      --opt) opt_level="$2"; shift 2 ;;
      --no-extra) with_extra="0"; shift ;;
      --with-extra) with_extra="1"; shift ;;
      --json) json_out="$2"; shift 2 ;;
      --min-score) min_score="$2"; shift 2 ;;
      *) extra_args+=("$1"); shift ;;
    esac
  done

  local pit alien_bin stdlib
  pit="$(require_pit)"
  alien_bin="$(resolve_alien)"
  stdlib="$(resolve_stdlib "$alien_bin")"
  if [ -z "$alien_bin" ] || [ -z "$stdlib" ]; then
    echo "[ERROR] alien compiler or stdlib not found (ALIEN=${alien_bin:-missing}, ALIEN_STDLIB=${stdlib:-missing})" >&2
    exit 1
  fi

  local build_cmd test_cmd stage_excl
  case "$target" in
    src/world/*.aln)
      stage_excl="build,.git,site,cloud,docs,.redteam,.arcade,contracts,scripts,wasm"
      if [ "$with_extra" = "1" ] && [ -f "$REPO_ROOT/tests/pit_world_extra_test.aln" ]; then
        build_cmd="$alien_bin $opt_level --lib-dir src --lib-dir $stdlib --file tests/world_test.aln --bin ./wt_pit && $alien_bin $opt_level --lib-dir src --lib-dir $stdlib --file tests/pit_world_extra_test.aln --bin ./wte_pit"
        test_cmd="./wt_pit && ./wte_pit"
      else
        build_cmd="$alien_bin $opt_level --lib-dir src --lib-dir $stdlib --file tests/world_test.aln --bin ./wt_pit"
        test_cmd="./wt_pit"
      fi
      ;;
    wasm/ops/*.aln)
      stage_excl="build,.git,site,cloud,docs,.redteam,.arcade,contracts,scripts,src"
      if [ "$with_extra" = "1" ] && [ -f "$REPO_ROOT/tests/pit_ops_extra_test.aln" ]; then
        build_cmd="$alien_bin $opt_level --lib-dir wasm --lib-dir $stdlib --file tests/ops_leaf_test.aln --bin ./ot_pit && $alien_bin $opt_level --lib-dir wasm --lib-dir $stdlib --file tests/pit_ops_extra_test.aln --bin ./ote_pit"
        test_cmd="./ot_pit && ./ote_pit"
      else
        build_cmd="$alien_bin $opt_level --lib-dir wasm --lib-dir $stdlib --file tests/ops_leaf_test.aln --bin ./ot_pit"
        test_cmd="./ot_pit"
      fi
      ;;
    *)
      echo "[ERROR] Unsupported target path (expected src/world/*.aln or wasm/ops/*.aln): $target" >&2
      exit 1
      ;;
  esac

  local args=(run --target "$target" --kinds "$kinds" --jobs "$jobs" --stage-dir . --stage-exclude "$stage_excl" --build-cmd "$build_cmd" --test-cmd "$test_cmd" --timeout "$timeout_s" --schema v3)
  if [ -n "$json_out" ]; then
    mkdir -p "$(dirname "$json_out")"
    args+=(--json "$json_out")
  fi
  if [ -n "$min_score" ]; then
    args+=(--min-score "$min_score")
  fi
  if [ "${#extra_args[@]}" -gt 0 ]; then
    args+=("${extra_args[@]}")
  fi

  (cd "$REPO_ROOT" && "$pit" "${args[@]}")
}

cmd_ci_fast() {
  local kinds="all"
  while [ $# -gt 0 ]; do
    case "$1" in
      --kinds) kinds="$2"; shift 2 ;;
      *) shift ;;
    esac
  done
  cmd_scan --kinds "$kinds"
  cmd_equivalents all --kinds "$kinds"
  cmd_schemata all --kinds "$kinds"
}

sub="${1:-help}"
shift || true
case "$sub" in
  build-pit) cmd_build_pit "$@" ;;
  scan) cmd_scan "$@" ;;
  equivalents) cmd_equivalents "$@" ;;
  schemata) cmd_schemata "$@" ;;
  run) cmd_run "$@" ;;
  ci-fast) cmd_ci_fast "$@" ;;
  help|--help|-h)
    sed -n '2,15p' "$0"
    ;;
  *)
    echo "[ERROR] Unknown subcommand: $sub" >&2
    exit 1
    ;;
esac
