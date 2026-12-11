/** Wordmark: the NAV line over the dashed limit under it. */
export function Mark() {
  return (
    <span className="brand">
      <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
        <rect x="0" y="3" width="22" height="2.5" fill="var(--ice)" />
        <path d="M0 13.5h22" stroke="var(--amber)" strokeWidth="2.5" strokeDasharray="5 3.5" />
      </svg>
      ShareRoute
    </span>
  );
}
