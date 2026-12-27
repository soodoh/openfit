import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import type { RoutinesPage } from "@/e2e/pages/routines.page";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { Routine } from "@/lib/contracts/routine";
import type { RoutineDay } from "@/lib/contracts/routine-day";

/** A routine with one empty day, and three exercises to put in it. */
async function createEmptyDay(page: Page) {
	const routineName = `Superset ${randomUUID().slice(0, 8)}`;
	const routine = await send<Routine>(page, "post", "/api/routines", {
		name: routineName,
	});
	const day = await send<RoutineDay>(page, "post", "/api/routine-days", {
		routineId: routine.id,
		description: "Paired day",
	});
	const response = await page.request.get("/api/exercises?limit=3");
	await e2eExpect(response).toBeOK();
	const { page: exercises }: { page: { id: string; name: string }[] } =
		await response.json();
	return { routineName, dayId: day.id, exercises };
}

/** A routine day holding one superset with a single round: 8 × 60, then 12 × 25. */
async function createSupersetDay(page: Page) {
	const {
		routineName,
		dayId,
		exercises: [first, second],
	} = await createEmptyDay(page);
	const workout = await send<WorkoutResult>(page, "post", "/api/set-groups", {
		routineDayId: dayId,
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
	await send(page, "post", "/api/sets", {
		setGroupId: group.id,
		exerciseId: second.id,
		reps: 12,
		weight: 25,
	});
	return { routineName, dayId, exerciseName: first.name };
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

/** Opens the routine's day in the builder, with its group expanded. */
async function openDay(
	routinesPage: RoutinesPage,
	routineName: string,
	exerciseName: string,
) {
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
	"adds a round to a superset in a routine day and in its session @webkit",
	async ({ page, baseURL, routinesPage, workoutPage }) => {
		await registerFreshUser(page, baseURL, "superset-round");
		const { routineName, dayId, exerciseName } = await createSupersetDay(page);
		await addRound(
			page,
			await openDay(routinesPage, routineName, exerciseName),
		);
		await page.reload();
		await expectRounds(
			await openDay(routinesPage, routineName, exerciseName),
			2,
		);

		await send(page, "post", "/api/sessions", { templateId: dayId });
		await workoutPage.goto();
		const superset = workoutPage.exerciseList.first();
		await expectRounds(superset, 2);
		await addRound(page, superset);
		await page.reload();
		await expectRounds(superset, 3);
	},
);

e2eTest(
	"adds an exercise to a superset in a routine day and in its session @webkit",
	async ({ page, baseURL, routinesPage, workoutPage }) => {
		await registerFreshUser(page, baseURL, "superset-add");
		const {
			routineName,
			dayId,
			exercises: [first, second, third],
		} = await createEmptyDay(page);
		await send(page, "post", "/api/set-groups", {
			routineDayId: dayId,
			exerciseId: first.id,
			numSets: 1,
		});

		const builder = await openDay(routinesPage, routineName, first.name);
		await builder
			.getByRole("button", { name: "Add exercise to superset" })
			.click();
		await addExercise(page, second.name, 2);
		await page.reload();
		await expectSuperset(
			await openDay(routinesPage, routineName, first.name),
			3,
		);

		await send(page, "post", "/api/sessions", { templateId: dayId });
		await workoutPage.goto();
		const superset = workoutPage.exerciseList.first();
		await expectSuperset(superset, 3);
		await superset.getByRole("button", { name: /^Tools for/ }).click();
		await page
			.getByRole("menuitem", { name: "Add exercise to superset" })
			.click();
		await addExercise(page, third.name, 1);
		await page.reload();
		await expectSuperset(superset, 4);
	},
);

e2eTest(
	"reaches the exercise picker's equipment menu by keyboard",
	async ({ page, baseURL, routinesPage }) => {
		await registerFreshUser(page, baseURL, "superset-keyboard");
		const { routineName, exerciseName } = await createSupersetDay(page);
		const builder = await openDay(routinesPage, routineName, exerciseName);
		// A new lifter has no gym, so the menu reads "All"
		const menu = page.getByRole("button", { name: "All", exact: true });

		await builder.getByPlaceholder("Search exercises...").focus();
		await page.keyboard.press("Tab");
		await e2eExpect(menu).toBeFocused();
		await page.keyboard.press("Tab");
		await e2eExpect(
			builder.getByRole("spinbutton", { name: "Number of sets" }),
		).toBeFocused();
		await e2eExpect(menu).toBeHidden();

		await builder
			.getByRole("button", { name: "Add exercise to superset" })
			.click();
		const dialog = page.getByRole("dialog", {
			name: "Add Exercise to Superset",
		});
		const input = dialog.getByPlaceholder("Search exercises...");
		await input.focus();
		// Back from the dialog's first control, the open list and all, to its last
		await e2eExpect(menu).toBeVisible();
		await page.keyboard.press("Shift+Tab");
		await e2eExpect(
			dialog.getByRole("button", { name: "Close" }),
		).toBeFocused();
		await e2eExpect(menu).toBeHidden();
		await input.focus();
		await page.keyboard.press("Tab");
		await e2eExpect(menu).toBeFocused();
		await page.keyboard.press("Enter");
		const allEquipment = page.getByRole("menuitem", { name: "All Equipment" });
		await e2eExpect(allEquipment).toBeFocused();
		await page.keyboard.press("Enter");
		await e2eExpect(menu).toBeFocused();
		await page.keyboard.press("Shift+Tab");
		await e2eExpect(input).toBeFocused();
		// A term the seeded catalogue matches more often than the list can show
		await page.keyboard.type("press");
		const options = page.getByRole("option");
		await e2eExpect(options.first()).toBeVisible();
		const eighth = options.nth(7);
		await e2eExpect(eighth).not.toBeInViewport();
		for (let presses = 0; presses < 7; presses++) {
			await page.keyboard.press("ArrowDown");
		}
		await e2eExpect(eighth).toHaveAttribute("aria-selected", "true");
		await e2eExpect(eighth).toBeInViewport({ ratio: 0.9 });
		const chosen = await eighth.locator("span.font-medium").innerText();
		await page.keyboard.press("Enter");

		await e2eExpect(input).toHaveValue(chosen);
		await e2eExpect(
			dialog.getByRole("button", { name: "Add to Superset" }),
		).toBeEnabled();
		await page.keyboard.press("Tab");
		await e2eExpect(dialog.getByLabel("Number of sets")).toBeFocused();
	},
);
