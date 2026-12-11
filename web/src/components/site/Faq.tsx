"use client";
import { useState } from "react";

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [on, setOn] = useState(0);
  return (
    <div className="faq">
      <ul>
        <li className="faq-title"><h2>Fair questions</h2></li>
        {items.map((it, i) => (
          <li key={it.q}>
            <button type="button" aria-expanded={i === on} onClick={() => setOn(i)} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>{it.q}</button>
            <p className="faq-inline" hidden={i !== on}>{it.a}</p>
          </li>
        ))}
      </ul>
      <p className="faq-pane" key={on} aria-live="polite">{items[on].a}</p>
    </div>
  );
}
