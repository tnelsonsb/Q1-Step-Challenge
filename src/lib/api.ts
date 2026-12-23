import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Database } from "./database.types";
import { createClient } from "./supabase/server";
import type { Me } from "./types";

type Functions = Database["public"]["Functions"];

/** A message from the database that is written for the person using the site. */
export class RuleError extends Error {}

function toError(error: PostgrestError) {
  if (error.code === "P0001" || (error.code === "42501" && !error.message.startsWith("permission denied"))) {
    return new RuleError(error.message);
  }
  return new Error(`Database call failed (${error.code || "network"}): ${error.message}`);
}

/** Call a database function as the signed-in person. T is the matching shape from ./types. */
export async function call<T, F extends keyof Functions & string = keyof Functions & string>(
  fn: F,
  args?: Functions[F]["Args"],
): Promise<T> {
  const supabase = await createClient();
  // The generic name hides which overload applies, so the argument type is checked above instead.
  const { data, error } = await supabase.rpc(fn, args as never);
  if (error) throw toError(error);
  return data as T;
}

export async function isSignedIn() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return Boolean(data?.claims);
}

export const getMe = cache(async (): Promise<Me> => {
  if (!(await isSignedIn())) redirect("/login");
  return call<Me>("get_me");
});

/** Page guards choose where to send people. The database enforces access regardless. */
export async function requireParticipant() {
  const me = await getMe();
  if (!me.enrolled) redirect(me.is_organizer ? "/organizer" : "/join");
  return me;
}

export async function requireMember() {
  const me = await getMe();
  if (!me.enrolled && !me.is_organizer) redirect("/join");
  return me;
}

export async function requireOrganizer() {
  const me = await getMe();
  if (!me.is_organizer) redirect("/");
  return me;
}
