import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { Routine } from "@/lib/contracts/routine";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/types";

const ROUTINE = "Undo routine";

async function send<T>(
	page: Page,
	method: "post" | "patch",
	path: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await page.request[method](path, { data });
	await e2eExpect(response).toBeOK();
	return response.json();
}

/**
 * Adds three exercises to a session or routine day: three sets of 5, 6 and 7
 * reps, then a commented exercise with a single set, then one more set.
 */
async function addPlan(
	page: Page,
	owner: { sessionId: string } | { routineDayId: string },
) {
	const response = await page.request.get("/api/exercises?limit=3");
	await e2eExpect(response).toBeOK();
	const { page: exercises }: { page: { id: string; name: string }[] } =
		await response.json();
	let workout: WorkoutResult | undefined;
	for (const [index, { id }] of exercises.entries()) {
		workout = await send<WorkoutResult>(page, "post", "/api/set-groups", {
			...owner,
			exerciseId: id,
			numSets: index === 0 ? 3 : 1,
		});
	}
	const [first, middle] = workout?.setGroups ?? [];
	if (!first || !middle) throw new Error("Missing set groups");
	for (const [index, { id }] of first.sets.entries()) {
		await send(page, "patch", `/api/sets/${id}`, {
			reps: 5 + index,
			rpe: 8,
			restTime: 90,
			completed: index === 1,
		});
	}
	await send(page, "patch", `/api/set-groups/${middle.id}`, {
		comment: "Slow lowering",
	});
	return exercises.map(({ name }) => name);
}

async function expectReps(scope: Locator, reps: string[]) {
	const inputs = scope.getByRole("textbox", { name: "Reps" });
	await e2eExpect(inputs).toHaveCount(reps.length);
	for (const [index, value] of reps.entries()) {
		await e2eExpect(inputs.nth(index)).toHaveValue(value);
	}
}

/** Presses Undo, and waits for the restored set to be saved. */
async function undo(page: Page) {
	const restored = page.waitForResponse("**/api/sets/restore");
	await page
		.getByLabel("Notifications")
		.getByRole("button", { name: "Undo" })
		.click();
	e2eExpect((await restored).ok()).toBe(true);
}

e2eTest(
	"puts a deleted set back where it was in a session @webkit",
	async ({ page, baseURL, workoutPage }) => {
		await registerFreshUser(page, baseURL, "undo-session");
		const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
			name: "Undo day",
		});
		const names = await addPlan(page, { sessionId: session.id });
		await workoutPage.goto();
		const groups = workoutPage.exerciseList;
		const first = groups.first();
		const deleteSet = async (set: string) => {
			await page.getByRole("button", { name: `Details for ${set}` }).click();
			await page
				.getByRole("dialog", { name: "Set details" })
				.getByRole("button", { name: "Delete set" })
				.click();
		};
		const expectOriginal = async () => {
			await e2eExpect(groups).toHaveCount(3);
			for (const [index, name] of names.entries()) {
				await e2eExpect(groups.nth(index)).toHaveAccessibleName(name);
			}
			await expectReps(first, ["5", "6", "7"]);
			await e2eExpect(
				first.getByRole("button", { name: `unmark set 2 for ${names[0]}` }),
			).toBeVisible();
			await e2eExpect(first.getByText("1/3 logged")).toBeVisible();
			await e2eExpect(groups.nth(1).getByText("Slow lowering")).toBeVisible();
		};
		await expectOriginal();

		await deleteSet(`set 2 for ${names[0]}`);
		await expectReps(first, ["5", "7"]);
		await undo(page);
		await expectOriginal();
		await page.reload();
		await expectOriginal();

		// The only set in its group, so the group goes and comes back with it.
		await deleteSet(`set 1 for ${names[1]}`);
		await e2eExpect(groups).toHaveCount(2);
		await undo(page);
		await expectOriginal();
		await page.reload();
		await expectOriginal();
	},
);

e2eTest(
	"puts a deleted set back where it was in a routine day @webkit",
	async ({ page, baseURL, routinesPage }) => {
		await registerFreshUser(page, baseURL, "undo-routine");
		const routine = await send<Routine>(page, "post", "/api/routines", {
			name: ROUTINE,
		});
		const day = await send<RoutineDay>(page, "post", "/api/routine-days", {
			routineId: routine.id,
			description: "Undo day",
		});
		const names = await addPlan(page, { routineDayId: day.id });
		const openDay = async () => {
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(ROUTINE);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Undo day/ })
				.click();
			return builder;
		};
		const toggles = (builder: Locator) =>
			builder.locator("[data-group-toggle]");
		const expectGroups = async (builder: Locator, expected: string[]) => {
			await e2eExpect(toggles(builder)).toHaveCount(expected.length);
			for (const [index, name] of expected.entries()) {
				await e2eExpect(toggles(builder).nth(index)).toContainText(name);
			}
		};

		let builder = await openDay();
		await expectGroups(builder, names);
		await toggles(builder).first().click();
		await builder.getByRole("button", { name: "Delete set" }).first().click();
		await expectReps(builder, ["6", "7"]);
		await undo(page);
		await expectReps(builder, ["5", "6", "7"]);
		await page.reload();
		builder = await openDay();
		await toggles(builder).first().click();
		await expectReps(builder, ["5", "6", "7"]);
		await toggles(builder).first().click();

		// The only set in its group, so the group goes and comes back with it.
		await toggles(builder).nth(1).click();
		await e2eExpect(builder.getByText("Slow lowering")).toBeVisible();
		await builder.getByRole("button", { name: "Delete set" }).click();
		await expectGroups(builder, [names[0], names[2]]);
		await undo(page);
		await expectGroups(builder, names);
		await page.reload();
		builder = await openDay();
		await expectGroups(builder, names);
		await toggles(builder).nth(1).click();
		await e2eExpect(builder.getByText("Slow lowering")).toBeVisible();
	},
);
