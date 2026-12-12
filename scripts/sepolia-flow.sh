#!/usr/bin/env bash
# Runs the ShareRoute core flow on Base Sepolia as real transactions and reads each result back from the chain.
# Needs contracts/deployments/base-sepolia.json, DEPLOYER_PRIVATE_KEY and TEST_USER_PRIVATE_KEY in .env.
# RPC=http://127.0.0.1:8561 rehearses on an anvil fork. Steps are appended to $FLOW_OUT as JSON lines.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/foundry-1.10.1:$HOME/.nvm/versions/node/v24.22.2/bin:$PATH"   # keeper imports .ts, needs Node 22.6 or later
RPC="${RPC:-https://sepolia.base.org}"
FLOW_OUT="${FLOW_OUT:-/tmp/sepolia-flow.jsonl}"; : > "$FLOW_OUT"
env_get() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }
DK=$(env_get DEPLOYER_PRIVATE_KEY); UK=$(env_get TEST_USER_PRIVATE_KEY)
D=$(cast wallet address --private-key "$DK"); U=$(cast wallet address --private-key "$UK")
dep() { jq -r ".$1" contracts/deployments/base-sepolia.json; }
SR=$(dep ShareRoute); USD=$(dep tUSD); SNDK=$(dep tSNDK); FEED=$(dep tSNDKFeed); NVDA=$(dep tNVDA); BUYER=$(dep ShareBuyer)
MAXU=$(cast max-uint)
say() { echo "== $*"; }
# send <key> <label> <proves> <to> <sig> [args...]: sends, requires status 1, logs hash and block
send() {
  local key=$1 label=$2 proves=$3; shift 3
  local r; r=$(cast send --rpc-url "$RPC" --private-key "$key" --json "$@")
  [ "$(jq -r .status <<<"$r")" = "0x1" ] || { echo "FAILED: $label"; echo "$r"; exit 1; }
  local h b; h=$(jq -r .transactionHash <<<"$r"); b=$(cast to-dec "$(jq -r .blockNumber <<<"$r")")
  jq -nc --arg step "$label" --arg tx "$h" --arg block "$b" --arg proves "$proves" '{step:$step,tx:$tx,block:($block|tonumber),proves:$proves}' >> "$FLOW_OUT"
  say "$label tx $h block $b"; LAST=$r
}
bal() { cast call --rpc-url "$RPC" "$1" 'balanceOf(address)(uint256)' "$2" | awk '{print $1}'; }
ev() { jq -r --arg t "$(cast keccak "$1")" '.logs[] | select(.topics[0]==$t) | .data' <<<"$LAST"; }

if [ -n "${FUND_USER:-}" ]; then send "$DK" "fund user wallet with gas" "second actor can transact" "$U" --value 0.00005ether; fi

send "$UK" "tUSD faucet" "user holds 10,000 tUSD" "$USD" 'faucet(address,uint256)' "$U" 10000000000
[ "$(bal "$USD" "$U")" -ge 10000000000 ] || { echo "faucet balance wrong"; exit 1; }
send "$UK" "approve tUSD to ShareRoute" "allowance set" "$USD" 'approve(address,uint256)' "$SR" "$MAXU"
[ "$(cast call --rpc-url "$RPC" "$USD" 'allowance(address,address)(uint256)' "$U" "$SR" | awk '{print $1}')" = "$MAXU" ] || { echo "allowance wrong"; exit 1; }

say "tSNDK multiplier $(cast call --rpc-url "$RPC" "$SNDK" 'multiplier()(uint256)')"
BEFORE_S=$(bal "$SNDK" "$U"); BEFORE_U=$(bal "$USD" "$U")
send "$UK" "swapUsdcForShares 1,000 tUSD into tSNDK, cap +50 bps" "share-exact swap: shares = tokens x 8, inside the basis cap" "$SR" 'swapUsdcForShares(address,uint256,int16,uint256)' "$SNDK" 1000000000 50 11000000000000000000
AFTER_S=$(bal "$SNDK" "$U"); AFTER_U=$(bal "$USD" "$U")
GOT=$(( AFTER_S - BEFORE_S )); SPENT=$(( BEFORE_U - AFTER_U ))
# SwapExecuted data words: usdcSpent, stockOut, sharesOutWad, navAnswer, navUpdatedAt, maxBasisBps
SH=$(cast to-dec "0x$(ev 'SwapExecuted(address,address,address,uint256,uint256,uint256,uint256,uint256,int16)' | cut -c3- | cut -c129-192)")
[ "$SH" = "$(bc <<<"$GOT * 8 * 10000000000")" ] || { echo "share count $SH is not 8 x $GOT tokens"; exit 1; }
say "spent $SPENT raw tUSD, got $GOT raw tSNDK (8 dec) = $SH shares wad (8x)"
echo "{\"swap\":{\"spentRaw\":$SPENT,\"stockOutRaw\":$GOT,\"sharesOutWad\":\"$SH\"}}" >> "$FLOW_OUT"

say "guard: same swap with cap -10 bps against a pool at about +30 bps must revert (eth_call)"
if G=$(cast call --rpc-url "$RPC" --from "$U" "$SR" 'swapUsdcForShares(address,uint256,int16,uint256)' "$SNDK" 1000000000 -10 0 2>&1); then echo "GUARD DID NOT HOLD: $G"; exit 1; fi
say "reverted as required: $G"
jq -nc --arg g "$G" '{guard:$g}' >> "$FLOW_OUT"

say "ShareBuyer integration: buy tNVDA through the example contract, cap 0 bps"
send "$UK" "approve tUSD to ShareBuyer" "allowance set" "$USD" 'approve(address,uint256)' "$BUYER" "$MAXU"
send "$UK" "ShareBuyer.buy 100 tUSD of tNVDA" "an integrating contract routes through ShareRoute and hands the tokens to the caller" "$BUYER" 'buy(address,uint256,int16,uint256)' "$NVDA" 100000000 0 0
[ "$(bal "$NVDA" "$U")" -gt 0 ] || { echo "no tNVDA received"; exit 1; }

EXP=$(( $(date +%s) + 604800 ))
send "$UK" "createOrder 500 tUSD of tSNDK at 0 bps vs NAV, 25 bps tip" "standing NAV-basis order, funds escrowed" "$SR" 'createOrder(address,uint256,int16,uint16,uint40,uint32)' "$SNDK" 500000000 0 25 "$EXP" 0
ID=$(cast call --rpc-url "$RPC" "$SR" 'lastId()(uint256)' | awk '{print $1}')
say "order id $ID, remaining $(cast call --rpc-url "$RPC" "$SR" 'orders(uint256)(address,uint40,uint32,int16,uint16,address,address,address,uint256)' "$ID" | tail -1)"

export NEXT_PUBLIC_SHAREROUTE_ADDRESS=$SR RPC_URL=$RPC CHAIN_ID=84532
say "keeper looks at the order while the pool is above NAV"
KOUT=$(cd web && node keeper/fill.mjs --once --dry-run 2>&1); echo "$KOUT"
jq -nc --arg k "$(grep "left alone" <<<"$KOUT")" '{keeperDryRun:$k}' >> "$FLOW_OUT"
grep -q "left alone" <<<"$KOUT" || { echo "keeper should have left the order alone"; exit 1; }

send "$DK" "NAV feed moves tSNDK to \$690" "the order limit follows NAV: pool is now under it" "$FEED" 'set(int256)' 69000000000
say "keeper run"
TIP_BEFORE=$(bal "$USD" "$D")
KOUT=$(cd web && KEEPER_PRIVATE_KEY=$DK node keeper/fill.mjs --once 2>&1); echo "$KOUT"
FILLTX=$(grep -oE '0x[0-9a-f]{64}' <<<"$KOUT" | tail -1)
[ -n "$FILLTX" ] || { echo "keeper did not fill"; exit 1; }
R=$(cast receipt --rpc-url "$RPC" --json "$FILLTX")
FB=$(cast to-dec "$(jq -r .blockNumber <<<"$R")")
LAST=$R
FSPENT=$(cast to-dec "0x$(ev 'OrderFilled(uint256,uint256,uint256,uint256,uint256,uint256)' | cut -c3- | cut -c1-64)")
TIP=$(( $(bal "$USD" "$D") - TIP_BEFORE ))
[ "$TIP" = "$(( FSPENT * 25 / 10000 ))" ] || { echo "tip $TIP is not 25 bps of $FSPENT"; exit 1; }
jq -nc --arg tx "$FILLTX" --argjson block "$FB" --argjson spent "$FSPENT" --argjson tip "$TIP" '{step:"keeper fillOrder",tx:$tx,block:$block,proves:"keeper filled the standing order and was paid exactly the 25 bps tip",spentRaw:$spent,tipRaw:$tip}' >> "$FLOW_OUT"
say "keeper filled: spent $FSPENT raw tUSD, tip $TIP raw tUSD, tx $FILLTX block $FB"

send "$DK" "NAV feed back to \$680" "market restored to its listed NAV" "$FEED" 'set(int256)' 68000000000

send "$UK" "createOrder 400 tUSD of tNVDA at -500 bps" "second standing order, funds escrowed" "$SR" 'createOrder(address,uint256,int16,uint16,uint40,uint32)' "$NVDA" 400000000 -500 10 "$EXP" 0
ID2=$(cast call --rpc-url "$RPC" "$SR" 'lastId()(uint256)' | awk '{print $1}')
B1=$(bal "$USD" "$U")
send "$UK" "cancelOrder #$ID2" "owner reclaims the full escrow" "$SR" 'cancelOrder(uint256)' "$ID2"
[ "$(( $(bal "$USD" "$U") - B1 ))" = 400000000 ] || { echo "refund wrong"; exit 1; }
REM=$(cast call --rpc-url "$RPC" "$SR" 'orders(uint256)(address,uint40,uint32,int16,uint16,address,address,address,uint256)' "$ID2" | tail -1 | awk '{print $1}')
[ "$REM" = 0 ] || { echo "order $ID2 not emptied"; exit 1; }
say "FLOW OK, steps in $FLOW_OUT"
