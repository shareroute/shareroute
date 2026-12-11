// EIP-6963 wallets arrive as extra "injected" connectors, one each. The generic injected
// connector is only listed for an old extension that sets window.ethereum without announcing.
export function walletList<T extends { id: string; type: string }>(connectors: readonly T[], hasEthereum: boolean): T[] {
  const announced = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
  const generic = hasEthereum && announced.length === 0;
  return [...announced, ...connectors.filter((c) => !announced.includes(c) && (c.id !== "injected" || generic))];
}
