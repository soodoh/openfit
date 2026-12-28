import type { Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import type { LogsPage } from "@/e2e/pages/logs.page";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { createCustomExercises } from "@/e2e/utils/catalog.helper";
import { follow } from "@/e2e/utils/journey.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { WorkoutSession } from "@/lib/types";

const WORKOUT = "Finished workout";

/** Registers a user with one finished workout: one set of one exercise. */
async function createFinishedWorkout(
	page: Page,
	baseURL: string | undefined,
	user: string,
) {
	await registerFreshUser(page, baseURL, user);
	const [exercise] = await createCustomExercises(page.request, "Logged row");
	const end = Date.now() - 60_000;
	const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
		name: WORKOUT,
		startTime: end - 30 * 60_000,
		endTime: end,
	});
	const { setGroups } = await send<WorkoutResult>(
		page,
		"post",
		"/api/set-groups",
		{ sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
	);
	return { exercise, setGroups };
}

/** Opens the finished workout from Logs, with its sets showing. */
async function openFinishedWorkout(page: Page, logsPage: LogsPage) {
	await follow(page, "Logs");
	await logsPage.listButton.click();
	await logsPage.listCard(WORKOUT).click();
	const workout = logsPage.dialog(WORKOUT);
	await workout.locator("[data-group-toggle]").click();
	return workout;
}

test("shows a set edited in a finished workout in the exercise's history", async ({
	page,
	baseURL,
	exercisesPage,
	logsPage,
}) => {
	const { exercise, setGroups } = await createFinishedWorkout(
		page,
		baseURL,
		"edit-finished",
	);
	const setId = setGroups[0].sets[0].id;
	await send(page, "patch", `/api/sets/${setId}`, {
		reps: 5,
		weight: 100,
		completed: true,
	});

	const openHistory = async () => {
		await exercisesPage.search(exercise.name);
		await exercisesPage.historyButton(exercise.name).click();
		return exercisesPage
			.detail(exercise.name)
			.getByRole("listitem")
			.filter({ hasText: WORKOUT });
	};
	await exercisesPage.goto();
	const history = await openHistory();
	await expect(history).toContainText(/100 \S+ × 5/);
	await page.keyboard.press("Escape");

	const workout = await openFinishedWorkout(page, logsPage);
	const reps = workout.getByRole("textbox", { name: "Reps" });
	await expect(reps).toHaveValue("5");
	const saved = page.waitForResponse(
		(response) =>
			response.url().endsWith(`/api/sets/${setId}`) &&
			response.request().method() === "PATCH",
	);
	await reps.fill("9");
	await reps.blur();
	expect((await saved).ok()).toBe(true);
	await expect(reps).toHaveValue("9");
	await workout.getByRole("button", { name: "Close", exact: true }).click();

	await follow(page, "Exercises");
	await expect(await openHistory()).toContainText(/100 \S+ × 9/);
});

test("keeps the previous value in a finished workout when a typo is left", async ({
	page,
	baseURL,
	dashboardPage,
	logsPage,
}) => {
	const { setGroups } = await createFinishedWorkout(
		page,
		baseURL,
		"typo-finished",
	);
	const setId = setGroups[0].sets[0].id;
	await send(page, "patch", `/api/sets/${setId}`, {
		reps: 5,
		weight: 100,
		completed: true,
	});
	await dashboardPage.goto();
	const sent: unknown[] = [];
	page.on("request", (request) => {
		if (request.url().endsWith(`/api/sets/${setId}`)) {
			sent.push(request.postDataJSON());
		}
	});
	const workout = await openFinishedWorkout(page, logsPage);
	const reps = workout.getByRole("textbox", { name: "Reps" });
	const weight = workout.getByRole("textbox", { name: "Weight" });

	await weight.fill("-5");
	await weight.blur();
	await expect(weight).toHaveValue("100");
	await reps.fill("12x");
	await reps.blur();
	await expect(reps).toHaveValue("5");

	// A readable entry saves, so anything the typos sent would be listed first.
	const saved = page.waitForResponse((response) =>
		response.url().endsWith(`/api/sets/${setId}`),
	);
	await weight.fill("62,5");
	await weight.blur();
	expect((await saved).ok()).toBe(true);
	await expect(weight).toHaveValue("62.5");
	expect(sent).toEqual([{ weight: 62.5 }]);
});

test("counts an exercise added to a finished workout on the dashboard", async ({
	page,
	baseURL,
	dashboardPage,
	logsPage,
}) => {
	const { exercise } = await createFinishedWorkout(
		page,
		baseURL,
		"add-to-finished",
	);
	await dashboardPage.goto();
	const recent = page.getByRole("button").filter({ hasText: WORKOUT });
	await expect(recent).toContainText("1 set");

	await follow(page, "Logs");
	await logsPage.listButton.click();
	await logsPage.listCard(WORKOUT).click();
	const workout = logsPage.dialog(WORKOUT);
	await workout.getByPlaceholder("Search exercises...").fill(exercise.name);
	await page
		.getByRole("option")
		.filter({ has: page.getByText(exercise.name, { exact: true }) })
		.click();
	await workout.getByRole("button", { name: "Add exercise" }).click();
	await expect(workout.locator("[data-group-toggle]")).toHaveCount(2);
	await workout.getByRole("button", { name: "Close", exact: true }).click();

	await follow(page, "Dashboard");
	await expect(recent).toContainText("2 sets");
});
