import type { Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { WorkoutSession } from "@/lib/types";

const WORKOUT = "Finished workout";

async function send<T>(
	page: Page,
	method: "get" | "post" | "patch",
	path: string,
	data?: Record<string, unknown>,
): Promise<T> {
	const response = await page.request[method](path, { data });
	await expect(response).toBeOK();
	return response.json();
}

/** Moves between pages with the app's own links: a page load would empty the cache. */
async function follow(
	page: Page,
	link: "Dashboard" | "Exercises" | "Logs",
): Promise<void> {
	await page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: link })
		.click();
	await expect(page).toHaveURL(
		link === "Dashboard" ? "/" : `/${link.toLowerCase()}`,
	);
}

test("shows a set edited in a finished workout in the exercise's history", async ({
	page,
	baseURL,
	exercisesPage,
	logsPage,
}) => {
	await registerFreshUser(page, baseURL, "edit-finished");
	const {
		page: [exercise],
	} = await send<{ page: { id: string; name: string }[] }>(
		page,
		"get",
		"/api/exercises?limit=1",
	);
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

	await follow(page, "Logs");
	await logsPage.listButton.click();
	await logsPage.listCard(WORKOUT).click();
	const workout = logsPage.dialog(WORKOUT);
	await workout.locator("[data-group-toggle]").click();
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

test("counts an exercise added to a finished workout on the dashboard", async ({
	page,
	baseURL,
	dashboardPage,
	logsPage,
}) => {
	await registerFreshUser(page, baseURL, "add-to-finished");
	const {
		page: [exercise],
	} = await send<{ page: { id: string; name: string }[] }>(
		page,
		"get",
		"/api/exercises?limit=1",
	);
	const end = Date.now() - 60_000;
	const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
		name: WORKOUT,
		startTime: end - 30 * 60_000,
		endTime: end,
	});
	await send(page, "post", "/api/set-groups", {
		sessionId: session.id,
		exerciseId: exercise.id,
		numSets: 1,
	});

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
