import { DrizzleError } from "drizzle-orm";

/** What went wrong, for an operator to read. */
export function messageOf(error: unknown): string {
	if (error instanceof DrizzleError && error.cause) {
		// Drizzle's own message names only the query, not what went wrong.
		return messageOf(error.cause);
	}
	return error instanceof Error ? error.message : String(error);
}

/** Runs `action`, and says in the error if it fails what could not be done. */
export function explainFailure(problem: string, action: () => void): void {
	try {
		action();
	} catch (error) {
		throw new Error(`${problem}: ${messageOf(error)}`, { cause: error });
	}
}
