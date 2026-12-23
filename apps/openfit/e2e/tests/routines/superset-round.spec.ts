import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type {
	RoutineDayResult,
	RoutineResult,
	WorkoutResult,
} from "@/lib/api-types";

async function post<T>(
	page: Page,
	path: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await page.request.post(path, { data });
	await e2eExpect(response).toBeOK();
	return response.json();
}

/** A routine day holding one superset with a single round: 8 × 60, then 12 × 25. */
async function createSupersetDay(page: Page) {
	const routineName = `Superset ${randomUUID().slice(0, 8)}`;
	const routine = await post<RoutineResult>(page, "/api/routines", {
		name: routineName,
	});
	const day = await post<RoutineDayResult>(page, "/api/routine-days", {
		routineId: routine.id,
		description: "Paired day",
	});
	const response = await page.request.get("/api/exercises?limit=2");
	await e2eExpect(response).toBeOK();
	const {
		page: [first, second],
	}: { page: { id: string; name: string }[] } = await response.json();
	const workout = await post<WorkoutResult>(page, "/api/set-groups", {
		routineDayId: day.id,
		type: "SUPERSET",
		exerciseId: first.id,
		numSets: 1,
	});
	const group = workout.setGroups?.[0];
	if (!group) throw new Error("Missing superset group");
	await e2eExpect(
		await page.request.patch(`/api/sets/${group.sets[0].id}`, {
			data: { reps: 8, weight: 60 },
		}),
	).toBeOK();
	await post(page, "/api/sets", {
		setGroupId: group.id,
		exerciseId: second.id,
		reps: 12,
		weight: 25,
	});
	return { routineName, dayId: day.id, exerciseName: first.name };
}

/** Adds a round from the superset's own menu, and waits for the lifter's confirmation. */
async function addRound(page: Page, scope: Locator) {
	await scope.getByRole("button", { name: "Add Set" }).click();
	await page.getByRole("menuitem", { name: "Add round (1 set each)" }).click();
	await e2eExpect(
		page.getByLabel("Notifications").getByText("Round added"),
	).toBeVisible();
}

async function expectRounds(scope: Locator, rounds: number) {
	const reps = scope.getByRole("textbox", { name: "Reps" });
	const weights = scope.getByRole("textbox", { name: "Weight" });
	await e2eExpect(reps).toHaveCount(rounds * 2);
	for (let index = 0; index < rounds * 2; index += 1) {
		const [rep, weight] = index % 2 === 0 ? ["8", "60"] : ["12", "25"];
		await e2eExpect(reps.nth(index)).toHaveValue(rep);
		await e2eExpect(weights.nth(index)).toHaveValue(weight);
	}
}

e2eTest(
	"adds a round to a superset in a routine day and in its session @webkit",
	async ({ page, baseURL, routinesPage, workoutPage }) => {
		await registerFreshUser(page, baseURL, "superset-round");
		const { routineName, dayId, exerciseName } = await createSupersetDay(page);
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

		await addRound(page, await openDay());
		await page.reload();
		await expectRounds(await openDay(), 2);

		await post(page, "/api/sessions", { templateId: dayId });
		await workoutPage.goto();
		const superset = workoutPage.exerciseList.first();
		await expectRounds(superset, 2);
		await addRound(page, superset);
		await page.reload();
		await expectRounds(superset, 3);
	},
);
