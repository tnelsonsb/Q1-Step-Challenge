"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="page stack">
      <h1>This page did not load</h1>
      <p>Nothing you saved was lost. Try again, and tell your organizer if it keeps happening.</p>
      <button className="button button-primary" onClick={reset}>Try again</button>
    </main>
  );
}
