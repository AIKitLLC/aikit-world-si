PYTHON ?= $(shell if [ -x .venv/bin/python ]; then echo .venv/bin/python; else echo python3; fi)
BUILD_DIR ?= build

ALIEN ?= $(shell if command -v alien >/dev/null 2>&1; then command -v alien; \
  elif [ -x "$$HOME/.alien/bin/alien" ]; then echo "$$HOME/.alien/bin/alien"; \
  elif [ -x "$$HOME/.cache/alien-src/build/alien" ]; then echo "$$HOME/.cache/alien-src/build/alien"; \
  elif [ -x "../alien/build/alien" ]; then echo "../alien/build/alien"; \
  else echo ""; fi)

ALIEN_STDLIB ?= $(shell if [ -n "$(ALIEN)" ]; then \
  real="$$(readlink -f "$(ALIEN)" 2>/dev/null || python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$(ALIEN)")"; \
  d="$$(dirname "$$real")"; \
  if [ -d "$$d/../lib" ]; then echo "$$d/../lib"; \
  elif [ -d "$$HOME/.alien/current/lib" ]; then echo "$$(readlink -f "$$HOME/.alien/current/lib" 2>/dev/null || echo "$$HOME/.alien/current/lib")"; \
  elif [ -d "$$HOME/.alien/lib" ]; then echo "$$HOME/.alien/lib"; \
  elif [ -d "$$HOME/.cache/alien-src/lib" ]; then echo "$$HOME/.cache/alien-src/lib"; \
  else echo ""; fi; fi)

.PHONY: all check test-fast build-wasm check-arch check-contracts check-docs check-i18n check-models check-browser sync-site pit-scan test-pit bench-perf bench-comp

all: check

check: test-fast check-arch check-contracts check-docs check-i18n check-models check-browser

build-wasm:
	@if [ -n "$(ALIEN)" ] && [ -n "$(ALIEN_STDLIB)" ]; then \
		"$(ALIEN)" --target wasm32 --strict-types --strict-c-abi -O1 --lib \
			--wasm-strip --wasm-no-eh --wasm-compact --wasm-min-pages 8 \
			--lib-dir src --lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file wasm/world_wasm.aln --out-obj site/aikit-world-si.wasm; \
		mkdir -p site/runtimes/studio-ops; \
		"$(ALIEN)" --target wasm32 --strict-types --strict-c-abi -O1 --lib \
			--wasm-strip --wasm-no-eh --wasm-compact --wasm-min-pages 8 \
			--lib-dir src --lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file wasm/comic_studio_ops_wasm.aln --out-obj site/runtimes/studio-ops/comic-studio-ops.wasm; \
		mkdir -p site/runtimes/raster; \
		"$(ALIEN)" --target wasm32 --strict-types --strict-c-abi -O1 --lib \
			--wasm-strip --wasm-no-eh --wasm-compact --wasm-min-pages 16 \
			--lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file wasm/comic_raster_wasm.aln --out-obj site/runtimes/raster/comic-raster.wasm; \
		"$(ALIEN)" --target wasm32 --strict-types --strict-c-abi -O2 --lib \
			--wasm-strip --wasm-no-eh --wasm-compact --wasm-min-pages 32 \
			--lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file wasm/aikit_edge_kernels_wasm.aln --out-obj wasm/aikit_edge_kernels.wasm; \
	else \
		echo "[INFO] alien binary not in PATH; verifying checked-in site/aikit-world-si.wasm"; \
	fi

test-fast: build-wasm
	@if [ -n "$(ALIEN)" ] && [ -n "$(ALIEN_STDLIB)" ]; then \
		mkdir -p "$(BUILD_DIR)"; \
		for f in src/world/*.aln tests/world_test.aln wasm/world_wasm.aln wasm/ops/*.aln wasm/comic_studio_ops_wasm.aln wasm/aikit_edge_kernels_wasm.aln tests/ops_leaf_test.aln tests/pit_world_extra_test.aln tests/pit_ops_extra_test.aln tests/pit_pose14_test.aln tests/pit_springpolicy_test.aln tests/pit_hybridbridge_test.aln tests/pit_edge_kernels_abi_test.aln tests/pit_swept120_test.aln tests/story_graph_cli.aln; do \
			"$(ALIEN)" --fmt-check --file "$$f"; \
		done; \
		for f in src/world/*.aln; do \
			"$(ALIEN)" --check-only --caps none --strict-types \
				--lib-dir src --lib-dir "$(ALIEN_STDLIB)" --file "$$f"; \
		done; \
		"$(ALIEN)" -O1 --lib-dir src --lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file tests/world_test.aln --bin "$(BUILD_DIR)/aikit-world-si-test"; \
		"./$(BUILD_DIR)/aikit-world-si-test" > "$(BUILD_DIR)/aikit-world-si-test.log" || { cat "$(BUILD_DIR)/aikit-world-si-test.log"; exit 1; }; \
		cat "$(BUILD_DIR)/aikit-world-si-test.log"; \
		grep -q " passed, 0 failed" "$(BUILD_DIR)/aikit-world-si-test.log" || { echo "[FAIL] aikit-world-si-test did not report its tests"; exit 1; }; \
		for f in wasm/ops/*.aln; do \
			"$(ALIEN)" --check-only --caps none --strict-types \
				--lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" --file "$$f"; \
		done; \
		"$(ALIEN)" -O1 --lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file tests/ops_leaf_test.aln --bin "$(BUILD_DIR)/ops-leaf-test"; \
		"./$(BUILD_DIR)/ops-leaf-test" > "$(BUILD_DIR)/ops-leaf-test.log" || { cat "$(BUILD_DIR)/ops-leaf-test.log"; exit 1; }; \
		cat "$(BUILD_DIR)/ops-leaf-test.log"; \
		grep -q " passed, 0 failed" "$(BUILD_DIR)/ops-leaf-test.log" || { echo "[FAIL] ops-leaf-test did not report its tests"; exit 1; }; \
		"$(ALIEN)" -O1 --lib-dir wasm --lib-dir "$(ALIEN_STDLIB)" \
			--file tests/story_graph_cli.aln --bin "$(BUILD_DIR)/story-graph-cli"; \
	else \
		echo "[SKIP] alien compiler not installed locally; verifying precompiled 0-import WASM ABI via Node"; \
	fi
	node scripts/verify_contracts_and_redteam.mjs
	node tests/cloudflare_r2_worker_test.mjs
	node tests/floorplan_compiler_test.mjs
	node tests/pose_kinematics_test.mjs
	node tests/spring_bridge_test.mjs
	node tests/edge_wasm_runtime_test.mjs
	node tests/swept120_edge_test.mjs
	node tests/production_workspace_test.mjs

check-arch:
	$(PYTHON) tools/arcade_alien.py check --min-balanced 0.85

sync-site:
	mkdir -p site/contracts
	cp contracts/openapi.yaml site/contracts/openapi.yaml
	cp architecture.spec.json site/contracts/architecture.spec.json

check-contracts: sync-site
	node scripts/verify_contracts_and_redteam.mjs

check-i18n:
	node tests/i18n_bilingual_test.mjs

check-models:
	node tests/uncensored_models_policy_test.mjs

check-browser:
	node tests/alien_browser_session_test.mjs

check-docs: sync-site check-i18n
	test -s site/llms.txt
	test -s site/onboard.md
	test -s site/aikit-world-si.wasm
	test -s site/runtimes/studio-ops/comic-studio-ops.wasm
	test -s site/benchmarks.html
	test -s site/benchmarks.js
	test -s site/studio_quick_create.js
	test -s site/studio_quick_create.css
	test -s site/studio_production.css
	test -s site/vendor/agul-canvas.js
	test -s site/.well-known/mcp/server-card.json
	test -s docs/CHANGELOG.md
	cmp -s contracts/openapi.yaml site/contracts/openapi.yaml
	cmp -s architecture.spec.json site/contracts/architecture.spec.json
	node --check site/app.js
	node --check site/studio_client_lib.js
	node --check site/benchmarks.js
	node --check site/studio_quick_create.js
	node --check site/studio_production.mjs
	@echo "[DOCS] PASS | llms.txt, onboard.md, aikit-world-si.wasm, comic-studio-ops.wasm, benchmarks.{html,js}, studio_quick_create.{js,css}, server-card.json, CHANGELOG.md, and site/contracts synced"

pit-scan:
	bash tools/run_alien_pit.sh ci-fast --kinds all

test-pit:
	bash tools/run_alien_pit.sh run src/world/governance_gates.aln --kinds fast --min-score 9000 --json build/pit_governance.json
	bash tools/run_alien_pit.sh run wasm/ops/comic_zip_guard.aln --kinds fast --min-score 9000 --json build/pit_zip_guard.json

bench-perf:
	node tests/perf_vitals_bench.mjs --strict

bench-comp:
	node scripts/score_competitors_30axes.mjs --check-sync --parity-wasm site/runtimes/studio-ops/comic-studio-ops.wasm
