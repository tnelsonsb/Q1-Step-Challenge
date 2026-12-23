"use client";

import { useState } from "react";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <>
      <button type="button" className="button button-quiet"
        onClick={() => navigator.clipboard.writeText(text).then(() => setState("copied"), () => setState("failed"))}>
        {label}
      </button>
      <span role="status">{state === "copied" ? "Copied." : state === "failed" ? "Copying is blocked here. Select the addresses above instead." : ""}</span>
    </>
  );
}
