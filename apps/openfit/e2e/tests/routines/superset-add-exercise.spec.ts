import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { RoutineDayResult, RoutineResult } from "@/lib/api-types";

async function post<T>(
	page: Page,
	path: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await page.request.post(path, { data });
	await e2eExpect(response).toBeOK();
	return response.json();
}

/** A routine day holding one normal group of a single set, and two more exercises. */
async function createDay(page: Page) {
	const routineName = `Pairing ${randomUUID().slice(0, 8)}`;
	const routine = await post<RoutineResult>(page, "/api/routines", {
		name: routineName,
	});
	const day = await post<RoutineDayResult>(page, "/api/routine-days", {
		routineId: routine.id,
		description: "Paired day",
	});
	const response = await page.request.get("/api/exercises?limit=3");
	await e2eExpect(response).toBeOK();
	const {
		page: [first, second, third],
	}: { page: { id: string; name: string }[] } = await response.json();
	await post(page, "/api/set-groups", {
		routineDayId: day.id,
		exerciseId: first.id,
		numSets: 1,
	});
	return {
		routineName,
		dayId: day.id,
		exerciseName: first.name,
		second: second.name,
		third: third.name,
	};
}

/** Fills in the open dialog, and waits for the lifter's confirmation. */
async function addExercise(page: Page, name: string, sets: number) {
	const dialog = page.getByRole("dialog", { name: "Add Exercise to Superset" });
	await dialog.getByPlaceholder("Search exercises...").fill(name);
	await page
		.getByRole("option")
		.filter({ has: page.getByText(name, { exact: true }) })
		.click();
	await dialog.getByLabel("Number of sets").fill(String(sets));
	await dialog.getByRole("button", { name: "Add to Superset" }).click();
	await e2eExpect(dialog).toBeHidden();
	await e2eExpect(
		page.getByLabel("Notifications").getByText("Exercise added to superset"),
	).toBeVisible();
}

async function expectSuperset(scope: Locator, sets: number) {
	await e2eExpect(scope.getByText("Superset", { exact: true })).toBeVisible();
	await e2eExpect(scope.getByRole("textbox", { name: "Reps" })).toHaveCount(
		sets,
	);
}

e2eTest(
	"adds an exercise to a superset in a routine day and in its session @webkit",
	async ({ page, baseURL, routinesPage, workoutPage }) => {
		await registerFreshUser(page, baseURL, "superset-add");
		const { routineName, dayId, exerciseName, second, third } =
			await createDay(page);
		const openDay = async () => {
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(routineName);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Paired day/ })
				.click();
			await builder
				.getByRole("button", { name: new RegExp(`^${exerciseName}`) })
				.click();
			return builder;
		};

		const builder = await openDay();
		await builder
			.getByRole("button", { name: "Add exercise to superset" })
			.click();
		await addExercise(page, second, 2);
		await page.reload();
		await expectSuperset(await openDay(), 3);

		await post(page, "/api/sessions", { templateId: dayId });
		await workoutPage.goto();
		const superset = workoutPage.exerciseList.first();
		await expectSuperset(superset, 3);
		await superset.getByRole("button", { name: /^Tools for/ }).click();
		await page
			.getByRole("menuitem", { name: "Add exercise to superset" })
			.click();
		await addExercise(page, third, 1);
		await page.reload();
		await expectSuperset(superset, 4);
	},
);
