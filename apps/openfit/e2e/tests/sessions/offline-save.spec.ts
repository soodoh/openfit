import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { WorkoutSession } from "@/lib/types";

async function post<T>(
	page: Page,
	path: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await page.request.post(path, { data });
	await e2eExpect(response).toBeOK();
	return response.json();
}

/** A session with two sets of one exercise, then a superset holding one round. */
async function createSession(page: Page) {
	const response = await page.request.get("/api/exercises?limit=3");
	await e2eExpect(response).toBeOK();
	const {
		page: [single, first, second],
	}: { page: { id: string; name: string }[] } = await response.json();
	const session = await post<WorkoutSession>(page, "/api/sessions", {
		name: "Offline day",
	});
	if (!session) throw new Error("Missing session");
	await post(page, "/api/set-groups", {
		sessionId: session.id,
		exerciseId: single.id,
		numSets: 2,
	});
	const workout = await post<WorkoutResult>(page, "/api/set-groups", {
		sessionId: session.id,
		type: "SUPERSET",
		exerciseId: first.id,
		numSets: 1,
	});
	const superset = workout.setGroups?.[1];
	if (!superset) throw new Error("Missing superset group");
	await post(page, "/api/sets", {
		setGroupId: superset.id,
		exerciseId: second.id,
	});
	return { singleName: single.name, firstName: first.name };
}

/** Waits for the failure message, then dismisses it so the next one stands alone. */
async function expectFailure(page: Page, title: string) {
	const notifications = page.getByLabel("Notifications");
	await e2eExpect(notifications.getByText(title)).toBeVisible();
	await notifications.getByRole("button", { name: /dismiss/i }).click();
	await e2eExpect(notifications.getByText(title)).toBeHidden();
}

async function chooseFromAddSet(page: Page, group: Locator, item: string) {
	await group.getByRole("button", { name: "Add Set" }).click();
	await page.getByRole("menuitem", { name: item }).click();
}

e2eTest(
	"says a save failed while offline and sends nothing on reconnect",
	async ({ context, page, baseURL, workoutPage }) => {
		await registerFreshUser(page, baseURL, "offline-save");
		const { singleName, firstName } = await createSession(page);
		await workoutPage.goto();
		const single = workoutPage.exerciseList.first();
		const superset = workoutPage.exerciseList.nth(1);
		await e2eExpect(single.getByText("0/2 logged")).toBeVisible();
		await e2eExpect(superset.getByText("0/2 logged")).toBeVisible();

		await context.setOffline(true);

		const addSet = single.getByRole("button", { name: "Add Set" });
		await addSet.click();
		await expectFailure(page, "Failed to add set");
		await e2eExpect(addSet).toBeEnabled();

		await chooseFromAddSet(page, superset, `Add set: ${firstName}`);
		await expectFailure(page, "Failed to add set");
		await chooseFromAddSet(page, superset, "Add round (1 set each)");
		await expectFailure(page, "Failed to add round");
		await e2eExpect(
			superset.getByRole("button", { name: "Add Set" }),
		).toBeEnabled();

		// A failed reorder puts the exercises back where they were.
		await page.getByRole("switch", { name: "Reorder exercises" }).click();
		await page.getByRole("button", { name: `Move ${singleName} down` }).click();
		await expectFailure(page, "Failed to reorder exercises");
		await e2eExpect(single).toHaveAccessibleName(singleName);

		await context.setOffline(false);
		await page.getByRole("switch", { name: "Reorder exercises" }).click();
		await addSet.click();
		await e2eExpect(single.getByText("0/3 logged")).toBeVisible();

		// Had any offline save been held, it would now have added sets too.
		await page.reload();
		await e2eExpect(single.getByText("0/3 logged")).toBeVisible();
		await e2eExpect(superset.getByText("0/2 logged")).toBeVisible();
		await e2eExpect(single).toHaveAccessibleName(singleName);
	},
);
