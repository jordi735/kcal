#!/usr/bin/env bash
# review-e2e.sh — Iterates through every Playwright e2e spec (existing AND
# planned-but-missing) with a fresh Codex context each time, autonomously
# building and maintaining tests/JOURNEYS.md, strengthening existing tests,
# and CREATING new spec files for uncovered journeys. State is held in
# /tmp/kcal-e2e-review/ so each invocation picks up where the last left off.
#
# Usage:
#   ./scripts/review-e2e.sh              # run continuously until all specs reviewed
#   ./scripts/review-e2e.sh --reset      # clear state and exit

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
STATE_DIR="/tmp/kcal-e2e-review"

if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--reset" ) ]]; then
  echo "Usage: $0 [--reset]" >&2
  exit 2
fi

if (( $# == 1 )); then
  rm -rf "$STATE_DIR"
  echo "State cleared. Run again without --reset to start fresh."
  exit 0
fi

cd "$REPO_ROOT"

if ! CODEX_BIN=$(type -P codex); then
  echo "Codex CLI not found on PATH. Install the standalone Codex CLI." >&2
  exit 1
fi

if ! "$CODEX_BIN" login status >/dev/null; then
  echo "Codex is not authenticated for this OS account. Run: $CODEX_BIN login" >&2
  exit 1
fi

mkdir -p "$STATE_DIR"

PROMPT_FILE="$REPO_ROOT/prompts/KCAL_E2E_REVIEW.md"
if [[ ! -s "$PROMPT_FILE" ]]; then
  echo "Missing or empty review instructions: $PROMPT_FILE" >&2
  exit 1
fi
PROMPT=$(<"$PROMPT_FILE")

# Consecutive command failures and successful-but-stalled turns are capped so a
# bad auth/session or misunderstood prompt cannot burn usage forever.
FAIL_COUNT=0
MAX_FAILURES=3
STALL_COUNT=0
MAX_STALLS=3
PREVIOUS_CURRENT="<missing>"

state_marker() {
  if [[ -f "$STATE_DIR/current.txt" ]]; then
    cat "$STATE_DIR/current.txt"
  else
    printf '<missing>'
  fi
}

print_summary() {
  local total="$1"
  echo ""
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "  All $total e2e specs handled."
  if [[ -f "$STATE_DIR/log.txt" ]]; then
    local review_status count
    for review_status in PASS FIXED ADDED CREATED REMOVED MISSING BUG_FOUND BROKEN_TEST; do
      count=$(awk -v marker=" — $review_status — " 'index($0, marker) { n++ } END { print n + 0 }' "$STATE_DIR/log.txt")
      printf '  %-12s %s\n' "$review_status" "$count"
    done
  fi
  echo "  Log: $STATE_DIR/log.txt"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
}

check_completion() {
  local has_manifest=0
  local has_current=0
  [[ -f "$STATE_DIR/manifest.txt" ]] && has_manifest=1
  [[ -f "$STATE_DIR/current.txt" ]] && has_current=1

  if (( has_manifest != has_current )); then
    echo "Corrupt state: manifest.txt and current.txt must either both exist or both be absent." >&2
    exit 1
  fi
  if (( has_manifest == 0 )); then
    return
  fi

  local total current
  # The state directory can outlive a checkout. Only resume a manifest
  # of distinct specs for this repository, including planned new files.
  if ! total=$(awk -v base="$REPO_ROOT/tests/e2e/" '
    index($0, base) != 1 || substr($0, length(base) + 1) !~ /^[^/]+\.spec\.ts$/ || seen[$0]++ { exit 1 }
    END { print NR }
  ' "$STATE_DIR/manifest.txt") || (( total == 0 )); then
    echo "Corrupt state: expected distinct absolute spec paths under $REPO_ROOT/tests/e2e/." >&2
    exit 1
  fi
  current=$(cat "$STATE_DIR/current.txt")
  # Check the decimal spelling and length before Bash arithmetic can
  # interpret leading zeroes as octal or wrap an oversized index.
  if [[ ! "$current" =~ ^(0|[1-9][0-9]*)$ ]] || (( ${#current} > ${#total} || current > total )); then
    echo "Corrupt state: current.txt must contain a decimal index from 0 to $total." >&2
    exit 1
  fi
  if (( current == total )); then
    print_summary "$total"
    exit 0
  fi
}

check_completion
PREVIOUS_CURRENT=$(state_marker)

while true; do
  echo ""
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "  Starting Codex e2e review pass — $(date '+%H:%M:%S')"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo ""

  # Keep the model inside this checkout plus the explicit state directory. The
  # command sandbox needs networking for the localhost Playwright server.
  if "$CODEX_BIN" exec \
    --ephemeral \
    --ignore-user-config \
    --ignore-rules \
    --model gpt-5.6-terra \
    --sandbox workspace-write \
    --cd "$REPO_ROOT" \
    --add-dir "$STATE_DIR" \
    --config 'approval_policy="never"' \
    --config 'service_tier="fast"' \
    --config 'features.fast_mode=true' \
    --config 'model_reasoning_effort="medium"' \
    --config 'sandbox_workspace_write.network_access=true' \
    --config 'web_search="disabled"' \
    --disable apps \
    --disable browser_use \
    --disable browser_use_external \
    --disable browser_use_full_cdp_access \
    --disable computer_use \
    --disable goals \
    --disable hooks \
    --disable image_generation \
    --disable in_app_browser \
    --disable multi_agent \
    --disable plugins \
    --disable remote_plugin \
    "$PROMPT"; then
    FAIL_COUNT=0
  else
    status=$?
    FAIL_COUNT=$((FAIL_COUNT + 1))
    echo "Codex exited non-zero ($status) (failure $FAIL_COUNT/$MAX_FAILURES)." >&2
    if (( FAIL_COUNT >= MAX_FAILURES )); then
      echo "Aborting after $MAX_FAILURES consecutive Codex failures. Inspect auth and state at $STATE_DIR." >&2
      exit 1
    fi
    echo "Sleeping 5s before retrying."
    sleep 5
    continue
  fi

  check_completion
  current=$(state_marker)
  if [[ "$current" == "$PREVIOUS_CURRENT" ]]; then
    STALL_COUNT=$((STALL_COUNT + 1))
    echo "WARN: review state did not advance (stall $STALL_COUNT/$MAX_STALLS) — marker is $current"
    if (( STALL_COUNT >= MAX_STALLS )); then
      echo "" >&2
      echo "ERROR: aborting after $MAX_STALLS consecutive stalls. Inspect state at $STATE_DIR" >&2
      exit 1
    fi
  else
    STALL_COUNT=0
  fi
  PREVIOUS_CURRENT="$current"

  sleep 5
done
