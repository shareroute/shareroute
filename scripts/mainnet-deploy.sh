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
KEY=$(get DEPLOYER_PRIVATE_KEY)
if [ -n "${REHEARSE:-}" ]; then OUT=broadcast-rehearsal; else OUT=broadcast; fi
(cd contracts && FOUNDRY_BROADCAST=$OUT "$FORGE" script script/Deploy.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast --slow) | tee "$LOG"
ADDRESS=$(jq -r '[.transactions[] | select(.transactionType == "CREATE")][0].contractAddress' "contracts/$OUT/Deploy.s.sol/8453/run-latest.json")
[[ "$ADDRESS" =~ ^0x[0-9a-fA-F]{40}$ ]] || { echo "no address found, see $LOG"; exit 1; }
[ "$(cast code "$ADDRESS" --rpc-url "$RPC")" != "0x" ] || { echo "no code at $ADDRESS"; exit 1; }
echo "NEXT_PUBLIC_SHAREROUTE_ADDRESS=$ADDRESS"
[ -z "${REHEARSE:-}" ] || { echo "rehearsal: .env and host left unchanged"; exit 0; }
if grep -q "^NEXT_PUBLIC_SHAREROUTE_ADDRESS=" .env; then sed -i '' "s/^NEXT_PUBLIC_SHAREROUTE_ADDRESS=.*/NEXT_PUBLIC_SHAREROUTE_ADDRESS=$ADDRESS/" .env; else printf '\nNEXT_PUBLIC_SHAREROUTE_ADDRESS=%s\n' "$ADDRESS" >> .env; fi
cd web
printf %s "$ADDRESS" | vercel env add NEXT_PUBLIC_SHAREROUTE_ADDRESS production --force
vercel deploy --prod --yes
