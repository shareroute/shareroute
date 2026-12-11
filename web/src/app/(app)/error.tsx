"use client";
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="empty page-error">
      <strong>Base did not answer</strong>
      <p>The market read failed on every public RPC. Nothing was signed or sent.</p>
      <button type="button" className="btn sm primary" onClick={reset}>Try again</button>
    </div>
  );
}
