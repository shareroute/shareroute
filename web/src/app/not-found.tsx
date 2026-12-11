import Link from "next/link";

export default function NotFound() {
  return (
    <main className="blocked">
      <div>
        <h1>Pick a market</h1>
        <p>Pick a market from the list to see its price, basis and depth.</p>
        <Link className="btn primary" href="/markets">Open Markets</Link>
      </div>
    </main>
  );
}
