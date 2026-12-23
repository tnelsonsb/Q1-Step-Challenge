"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { attempt } from "@/lib/attempt";
import { call } from "@/lib/api";
import { isWeek } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { Report } from "@/lib/types";
import { MAX_MINUTES, MAX_STEPS, wholeNumber } from "@/lib/whole-number";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function join(_: ActionState, data: FormData): Promise<ActionState> {
  const result: ActionState = await attempt(async () => {
    const reply = await call<{ ok: boolean; message?: string }>("enroll", {
      p_display_name: String(data.get("display_name") ?? ""),
      p_code: String(data.get("code") ?? ""),
    });
    return reply.ok ? {} : { error: reply.message };
  });
  if (result.error) return result;
  revalidatePath("/", "layout");
  redirect("/");
}

export async function rename(_: ActionState, data: FormData): Promise<ActionState> {
  return attempt(async () => {
    await call("update_display_name", { p_display_name: String(data.get("display_name") ?? "") });
    revalidatePath("/", "layout");
    return { message: "Display name updated." };
  });
}

export async function changePin(_: ActionState, data: FormData): Promise<ActionState> {
  return attempt(async () => {
    const reply = await call<{ ok: boolean; message?: string }>("change_pin", {
      p_current: String(data.get("current") ?? "").trim(), p_new: String(data.get("new") ?? "").trim(),
    });
    return reply.ok ? { message: "PIN changed." } : { error: reply.message };
  });
}

export type ReportState = {
  error?: string;
  fields?: { steps?: string; swim?: string; bike?: string };
  saved?: Report;
};

export async function submitReport(_: ReportState, data: FormData): Promise<ReportState> {
  const week = data.get("week");
  if (!isWeek(week)) return { error: "Reload the page and try again." };
  const trackedSteps = wholeNumber(data.get("steps"), MAX_STEPS);
  const swim = wholeNumber(data.get("swim"), MAX_MINUTES, "zero");
  const bike = wholeNumber(data.get("bike"), MAX_MINUTES, "zero");
  const minutes = "Use a whole number of minutes, or leave this blank for zero.";
  if (trackedSteps === null || swim === null || bike === null) {
    return {
      fields: {
        steps: trackedSteps === null ? "Enter a whole number from 0 to 1,000,000." : undefined,
        swim: swim === null ? minutes : undefined,
        bike: bike === null ? minutes : undefined,
      },
    };
  }
  return attempt(async () => {
    const saved = await call<Report>("submit_report", {
      p_week_start: week, p_tracked_steps: trackedSteps, p_swim_minutes: swim, p_bike_minutes: bike,
    });
    revalidatePath("/", "layout");
    return { saved };
  });
}
