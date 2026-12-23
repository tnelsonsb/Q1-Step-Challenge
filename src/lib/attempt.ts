import "server-only";
import { unstable_rethrow } from "next/navigation";
import { RuleError } from "./api";

/** Turn rule messages into form errors. Anything unexpected is logged and kept out of the page. */
export async function attempt<T extends object>(work: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof RuleError) return { error: error.message };
    console.error(error);
    return { error: "That did not save. Check your connection and try again." };
  }
}
