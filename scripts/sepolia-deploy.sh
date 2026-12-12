#!/usr/bin/env bash
# Deploys the Base Sepolia test assets and ShareRoute, writes contracts/deployments/base-sepolia.json.
# RPC=http://127.0.0.1:8561 rehearses on an anvil fork of Base Sepolia.
set -euo pipefail
cd "$(dirname "$0")/.."
FORGE="${FORGE:-$HOME/.local/foundry-1.10.1/forge}"
RPC="${RPC:-https://sepolia.base.org}"
KEY=$(grep -E '^DEPLOYER_PRIVATE_KEY=' .env | head -1 | cut -d= -f2-)
if [ "$RPC" = "https://sepolia.base.org" ]; then OUT=broadcast; else OUT=broadcast-rehearsal; fi
(cd contracts && FOUNDRY_BROADCAST=$OUT "$FORGE" script script/DeploySepolia.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast --slow)
jq . contracts/deployments/base-sepolia.json
