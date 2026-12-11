"use client";
import { encodeFunctionData, type Address } from "viem";
import { USDC, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { CopyButton } from "../CopyButton";

export type Planned =
  | { fn: "swapUsdcForShares"; args: readonly [Address, bigint, number, bigint] }
  | { fn: "createOrder"; args: readonly [Address, bigint, number, number, number, number] };

const NAMES = {
  swapUsdcForShares: ["stock", "usdcIn", "maxBasisBps", "minSharesOutWad"],
  createOrder: ["stock", "usdcAmount", "maxBasisBps", "tipBps", "expiry", "minSilence"],
} as const;

/** The call a wallet would be asked to sign, field by field, with its calldata and builder code suffix. */
export function transaction(plan: Planned) {
  const data = encodeFunctionData({ abi: shareRouteAbi, functionName: plan.fn, args: plan.args } as Parameters<typeof encodeFunctionData>[0]);
  return DATA_SUFFIX ? `${data}${DATA_SUFFIX.slice(2)}` : data;
}

export function TxPreview({ plan, open }: { plan: Planned; open: boolean }) {
  const usdc = Number(plan.args[1]) / 1e6;
  return (
    <details className="preview" open={open}>
      <summary>Transaction preview</summary>
      <dl className="lines num">
        <div><dt>Approve first</dt><dd>USDC.approve(ShareRoute, {String(plan.args[1])})</dd></div>
        <div><dt>USDC token</dt><dd>{USDC}</dd></div>
        <div><dt>Target</dt><dd>ShareRoute on Base, 8453</dd></div>
        <div><dt>Function</dt><dd>{plan.fn}</dd></div>
        {NAMES[plan.fn].map((name, i) => <div key={name}><dt>{name}</dt><dd>{String(plan.args[i])}</dd></div>)}
        <div className="strong"><dt>Most USDC that can leave</dt><dd>{usdc.toFixed(6)}</dd></div>
      </dl>
      <div className="code">
        <div className="code-head"><span>calldata{DATA_SUFFIX ? " with builder code" : ""}</span><CopyButton text={transaction(plan)} /></div>
        <pre tabIndex={0}><code>{transaction(plan)}</code></pre>
      </div>
    </details>
  );
}
