#!/usr/bin/env bash
# Deploys to Base mainnet, writes NEXT_PUBLIC_SHAREROUTE_ADDRESS into .env and the host, then redeploys the app.
# REHEARSE=http://127.0.0.1:8545 runs the deploy on a fork and writes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
get() { grep -E "^$1=" .env | head -1 | cut -d= -f2- || true; }
[ -n "${REHEARSE:-}" ] || [ -z "$(get NEXT_PUBLIC_SHAREROUTE_ADDRESS)" ] || { echo "NEXT_PUBLIC_SHAREROUTE_ADDRESS is already set in .env: nothing to do"; exit 1; }
RPC="${REHEARSE:-https://mainnet.base.org}"
LOG=$(mktemp)
FORGE="${FORGE:-$HOME/.local/foundry-1.10.1/forge}"   # B20 needs Foundry 1.9 or later
CAST="$(dirname "$FORGE")/cast"
KEY=$(get DEPLOYER_PRIVATE_KEY)
if [ -n "${REHEARSE:-}" ]; then OUT=broadcast-rehearsal; else OUT=broadcast; fi
(cd contracts && FOUNDRY_BROADCAST=$OUT "$FORGE" script script/Deploy.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast --slow) | tee "$LOG"
ADDRESS=$(jq -r '[.transactions[] | select(.transactionType == "CREATE")][0].contractAddress' "contracts/$OUT/Deploy.s.sol/8453/run-latest.json")
[[ "$ADDRESS" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "no address found, see $LOG"; exit 1; }
[ "$("$CAST" code "$ADDRESS" --rpc-url "$RPC")" != "0x" ] || { echo "no code at $ADDRESS"; exit 1; }
# the receipts page of the app scans events from this block
BLOCK=$(( $(jq -r '[.receipts[] | select(.contractAddress != null)][0].blockNumber' "contracts/$OUT/Deploy.s.sol/8453/run-latest.json") ))
echo "NEXT_PUBLIC_SHAREROUTE_ADDRESS=$ADDRESS"
echo "NEXT_PUBLIC_SHAREROUTE_DEPLOY_BLOCK=$BLOCK"
[ -z "${REHEARSE:-}" ] || { echo "rehearsal: .env and host left unchanged"; exit 0; }
HOST=(--global-config "$HOME/.vercel-profiles/kamal2") # the account that owns the shareroute project
for pair in "NEXT_PUBLIC_SHAREROUTE_ADDRESS=$ADDRESS" "NEXT_PUBLIC_SHAREROUTE_DEPLOY_BLOCK=$BLOCK"; do
  name=${pair%%=*}; value=${pair#*=}
  if grep -q "^$name=" .env; then sed -i '' "s/^$name=.*/$pair/" .env; else printf '\n%s\n' "$pair" >> .env; fi
  printf %s "$value" | (cd web && vercel env add "$name" production --force "${HOST[@]}")
done
cd web && vercel deploy --prod --yes "${HOST[@]}"
