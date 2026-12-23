"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { attempt } from "@/lib/attempt";
import { call } from "@/lib/api";
import { steps } from "@/lib/format";
import { MAX_MINUTES, MAX_STEPS, wholeNumber } from "@/lib/whole-number";

// The database checks the organizer role on every one of these calls.

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function change(work: () => Promise<ActionState>) {
  return attempt(async () => {
    const result = await work();
    if (!result.error) revalidatePath("/", "layout");
    return result;
  });
}

export async function correctReport(_: ActionState, data: FormData): Promise<ActionState> {
  const tracked = wholeNumber(data.get("steps"), MAX_STEPS);
  const swim = wholeNumber(data.get("swim"), MAX_MINUTES, "zero");
  const bike = wholeNumber(data.get("bike"), MAX_MINUTES, "zero");
  if (tracked === null || swim === null || bike === null) return { error: "Enter whole numbers: steps up to 1,000,000 and minutes up to 10,080." };
  return change(async () => {
    await call("org_correct_report", {
      p_report_id: text(data, "report"), p_tracked_steps: tracked, p_swim_minutes: swim, p_bike_minutes: bike, p_reason: text(data, "reason"),
    });
    return { message: "Correction recorded." };
  });
}

export async function setReportStatus(_: ActionState, data: FormData): Promise<ActionState> {
  const status = text(data, "status") === "excluded" ? "excluded" : "active";
  return change(async () => {
    await call("org_set_report_status", { p_report_id: text(data, "report"), p_status: status, p_reason: text(data, "reason") });
    return { message: status === "excluded" ? "Report excluded." : "Report restored." };
  });
}

export async function publishWeek(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    const result = await call<{ changed: boolean; revision: number; results?: number }>("publish_week", {
      p_week_start: text(data, "week"), p_expected_revision: Number(data.get("revision")), p_reason: text(data, "reason") || undefined,
    });
    return {
      message: result.changed
        ? `Published. ${steps(result.results ?? 0)} ${result.results === 1 ? "result is" : "results are"} in the standings.`
        : "This week was already published, so nothing changed. Review the current results below.",
    };
  });
}

export async function recordAward(_: ActionState, data: FormData): Promise<ActionState> {
  const slot = text(data, "slot") as "weekly" | "trilogy_top" | "trilogy_drawing";
  if (!text(data, "winner")) return { error: "Choose a winner from the pool." };
  return change(async () => {
    await call("org_record_award", {
      p_slot: slot, p_week_start: text(data, "week") || undefined, p_winner_id: text(data, "winner"),
      p_prize_awarded: text(data, "prize"), p_verified: data.get("verified") === "on", p_note: text(data, "note") || undefined,
    });
    return { message: "Winner recorded." };
  });
}

export async function voidAward(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_void_award", { p_award_id: text(data, "award"), p_reason: text(data, "reason") });
    return { message: "Award voided. It stays in the record." };
  });
}

export async function setLaunchDate(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_set_launch_date", { p_launch_date: text(data, "launch") });
    return { message: "Launch date saved." };
  });
}

export async function setSignupCode(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_set_signup_code", { p_code: text(data, "code") });
    return { message: "Signup code changed. The old code no longer works." };
  });
}

export async function updateTrailWeek(_: ActionState, data: FormData): Promise<ActionState> {
  const type = text(data, "prize_type");
  return change(async () => {
    await call("org_update_trail_week", {
      p_week_start: text(data, "week"), p_stop_name: text(data, "stop"), p_prompt: text(data, "prompt"),
      p_prize_name: text(data, "prize") || undefined, p_prize_type: type === "coffee" || type === "merchandise" ? type : undefined,
    });
    return { message: "Trail stop saved." };
  });
}

export async function resetPin(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    const pin = await call<string>("org_reset_pin", { p_user_id: text(data, "person") });
    return { message: `New PIN: ${pin}. Give it to them now, because it will not be shown again.` };
  });
}

export async function renamePerson(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_rename_person", { p_user_id: text(data, "person"), p_display_name: text(data, "display_name") });
    return { message: "Display name updated." };
  });
}

export async function removePerson(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_remove_person", { p_user_id: text(data, "person"), p_reason: text(data, "reason") });
    return { message: "Removed." };
  });
}

export async function restorePerson(_: ActionState, data: FormData): Promise<ActionState> {
  return change(async () => {
    await call("org_restore_person", { p_user_id: text(data, "person") });
    return { message: "Access restored." };
  });
}
