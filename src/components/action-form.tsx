"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";

export type ActionState = { error?: string; message?: string };
export type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;

/** A form with pending, error and success feedback. Typed values survive an error. */
export function ActionForm({
  action, submit, pendingLabel = "Saving…", tone = "primary", className, children,
}: {
  action: FormAction;
  submit: string;
  pendingLabel?: string;
  tone?: "primary" | "quiet" | "danger";
  className?: string;
  children?: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.error) alert.current?.focus(); }, [state]);

  return (
    <form
      action={dispatch}
      className={className ?? "stack"}
      onSubmit={(event) => {
        // Submitting this way skips React's automatic form reset.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => dispatch(data));
      }}
    >
      {children}
      {state.error && <p ref={alert} tabIndex={-1} role="alert" className="notice notice-error">{state.error}</p>}
      {state.message && !pending && <p role="status" className="notice notice-ok">{state.message}</p>}
      <button className={`button button-${tone}`} disabled={pending}>{pending ? pendingLabel : submit}</button>
    </form>
  );
}
