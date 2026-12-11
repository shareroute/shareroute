#!/usr/bin/env bash
# Boots a Base mainnet fork, runs the keeper and swap helper end to end against it, and shuts the fork down.
set -euo pipefail
cd "$(dirname "$0")/.."
FOUNDRY="${FOUNDRY:-$HOME/.local/foundry-1.10.1}"   # B20 needs Foundry 1.9 or later
PORT="${PORT:-8551}"
"$FOUNDRY/anvil" --fork-url "${BASE_RPC_URL:-https://base-rpc.publicnode.com}" --hardfork base:Denim --port "$PORT" --silent &
ANVIL=$!
trap 'kill $ANVIL' EXIT
until "$FOUNDRY/cast" block-number --rpc-url "http://127.0.0.1:$PORT" >/dev/null 2>&1; do sleep 1; done
(cd contracts && "$FOUNDRY/forge" build >/dev/null)
cd web && FORK_RPC_URL="http://127.0.0.1:$PORT" node --test test/keeper.fork.test.mjs test/execute.fork.test.mjs
