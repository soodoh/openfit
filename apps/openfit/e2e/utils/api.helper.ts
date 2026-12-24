import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import type { Routine } from "@/lib/contracts/routine";

/** Calls the API as the page's signed-in user, and returns the response's JSON. */
export async function send<T>(
	page: Page,
	method: "get" | "post" | "patch",
	path: string,
	data?: Record<string, unknown>,
): Promise<T> {
	const response = await page.request[method](path, { data });
	await expect(response).toBeOK();
	return response.json();
}

/** Creates a routine, passes it to `run`, and deletes it even when `run` throws. */
export async function withRoutine(
	page: Page,
	name: string,
	run: (routine: Routine) => Promise<void>,
): Promise<void> {
	const routine = await send<Routine>(page, "post", "/api/routines", { name });
	try {
		await run(routine);
	} finally {
		await expect(
			await page.request.delete(`/api/routines/${routine.id}`),
		).toBeOK();
	}
}
