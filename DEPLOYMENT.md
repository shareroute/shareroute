# ShareRoute deployments

This file is the canonical list of deployed contract addresses for ShareRoute. Every new deployment is added here.

## Base mainnet (chain id 8453)

The product contract is source verified on Sourcify (exact match). It is deployed with 13 Coinbase tokenized stock markets registered, USDC as the quote asset and a 50 bps keeper tip cap.

| Contract | Address | Explorer |
|---|---|---|
| ShareRoute (product contract) | `0xD226A76D04E120FF1cd81E0cB36CF71DAC567372` | [view](https://basescan.org/address/0xD226A76D04E120FF1cd81E0cB36CF71DAC567372) |
| Deploy transaction | `0xe590ebc18245ccc4cf13d5688b9204419302046e815ca1255a63c9f309840645` | [view](https://basescan.org/tx/0xe590ebc18245ccc4cf13d5688b9204419302046e815ca1255a63c9f309840645) |
| Deploy block | 69736373 | [view](https://basescan.org/block/69736373) |
| Verification | exact match | [Sourcify](https://repo.sourcify.dev/8453/0xD226A76D04E120FF1cd81E0cB36CF71DAC567372) |

## Base Sepolia (chain id 84532)

The product contract is source verified on Sourcify. Coinbase tokenized stocks are not on Sepolia, so it runs against Sepolia test tokens with the same interfaces.

| Contract | Address | Explorer |
|---|---|---|
| ShareRoute (product contract) | `0xcC20fe2CB9A412fA80BB1B7f5E15f17Ef218a7ee` | [view](https://sepolia.basescan.org/address/0xcC20fe2CB9A412fA80BB1B7f5E15f17Ef218a7ee) |
| ShareBuyer (example integrator) | `0x7f06DB7c71b52D9aDfd85517BEb5caee6157FE87` | [view](https://sepolia.basescan.org/address/0x7f06DB7c71b52D9aDfd85517BEb5caee6157FE87) |
| tUSD "Test USD (Sepolia)" (test asset) | `0xD226A76D04E120FF1cd81E0cB36CF71DAC567372` | [view](https://sepolia.basescan.org/address/0xD226A76D04E120FF1cd81E0cB36CF71DAC567372) |
| tSNDK "Test SNDK share token (Sepolia)", 8 shares per token (test asset) | `0x7BA449fc6B0834a302357503f5721ecb78b995B9` | [view](https://sepolia.basescan.org/address/0x7BA449fc6B0834a302357503f5721ecb78b995B9) |
| tSNDK NAV feed (test asset) | `0x27F3F747990CF8F4B5A1D9A574871ded6AA12735` | [view](https://sepolia.basescan.org/address/0x27F3F747990CF8F4B5A1D9A574871ded6AA12735) |
| tSNDK / tUSD pool (test asset) | `0x916F47433f5Ca449985d55426F6B0Af4B0c66a7b` | [view](https://sepolia.basescan.org/address/0x916F47433f5Ca449985d55426F6B0Af4B0c66a7b) |
| tNVDA "Test NVDA share token (Sepolia)", 1.000538 shares per token (test asset) | `0x504af4aB62A4a9ABb366C26CaB8032732598bD3f` | [view](https://sepolia.basescan.org/address/0x504af4aB62A4a9ABb366C26CaB8032732598bD3f) |
| tNVDA NAV feed (test asset) | `0xe4EbF5458127159767718D697bCB6B221Ef3BA59` | [view](https://sepolia.basescan.org/address/0xe4EbF5458127159767718D697bCB6B221Ef3BA59) |
| tNVDA / tUSD pool (test asset) | `0x419A929767899965c7Fbbdbbf394D55C4CDb0301` | [view](https://sepolia.basescan.org/address/0x419A929767899965c7Fbbdbbf394D55C4CDb0301) |
