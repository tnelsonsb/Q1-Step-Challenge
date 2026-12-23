import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page stack">
      <h1>No trail stop here</h1>
      <p>That address does not match a page on this site.</p>
      <p><Link href="/" className="button button-primary">Go to the home screen</Link></p>
    </main>
  );
}
