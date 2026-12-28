import type { Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import type { WorkoutPage } from "@/e2e/pages/workout.page";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { createCustomExercise, uniqueName } from "@/e2e/utils/catalog.helper";
import { follow } from "@/e2e/utils/journey.helper";
import type { WorkoutSession } from "@/lib/types";

/** The bodyweight exercise each test's user has. */
let pullUps: { id: string; name: string };

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "bodyweight-workout");
	pullUps = await createCustomExercise(page.request, {
		name: uniqueName("Pull-up"),
		muscle: "Lats",
		loadType: "bodyweight",
	});
});

/** Adds sets of pull-ups to the session. */
async function addPullUps(page: Page, sessionId: string, numSets: number) {
	await send(page, "post", "/api/set-groups", {
		sessionId,
		exerciseId: pullUps.id,
		numSets,
	});
}

async function logSet(
	workoutPage: WorkoutPage,
	number: number,
	{ weight, reps }: { weight: string; reps: string },
) {
	const set = workoutPage.activeWorkout.getByRole("group", {
		name: `set ${number} for ${pullUps.name}`,
	});
	await set.getByRole("textbox", { name: "Added weight (lb)" }).fill(weight);
	await set.getByRole("textbox", { name: "Reps" }).fill(reps);
	await set.getByRole("button", { name: /^Log / }).click();
	await expect(
		set.getByRole("button", { name: /^Logged: unmark/ }),
	).toBeVisible();
}

test("counts the body weight of a pull-up workout from start to review", async ({
	page,
	dashboardPage,
	exercisesPage,
	logsPage,
	workoutPage,
}) => {
	await send(page, "patch", "/api/user-profile", {
		bodyWeight: 180,
		bodyWeightUnit: "lb",
	});
	await dashboardPage.goto();
	await dashboardPage.clickNewWorkout();
	const create = page.getByRole("dialog", { name: "New Session" });
	await expect(
		create.getByRole("textbox", { name: "Body weight" }),
	).toHaveValue("180");
	await create.getByLabel("Session Name").fill("Pull day");
	await create.getByRole("button", { name: "Create Session" }).click();
	await expect(page).toHaveURL("/workout");

	const session = await send<WorkoutSession>(
		page,
		"get",
		"/api/sessions/current",
	);
	// The edit form later needs an end at least a minute after the start.
	await send(page, "patch", `/api/sessions/${session.id}`, {
		startTime: Date.now() - 2 * 60_000,
	});
	await addPullUps(page, session.id, 2);
	await workoutPage.goto();
	await logSet(workoutPage, 1, { weight: "0", reps: "12" });
	await logSet(workoutPage, 2, { weight: "25", reps: "5" });

	// 180 × 12 and 205 × 5.
	await workoutPage.clickFinishSession();
	const review = page.getByRole("dialog", { name: "Finish Workout" });
	await expect(review.getByText("3,185 lb", { exact: true })).toBeVisible();
	await workoutPage.confirmFinishSession();
	await expect(page).toHaveURL("/logs");

	await follow(page, "Dashboard");
	const volume = page.getByRole("region", { name: "Weekly volume" });
	const metrics = page
		.getByRole("region", { name: "Personal records" })
		.getByRole("button", { name: new RegExp(pullUps.name) })
		.locator("[data-record-metric]");
	const expectVolume = async (total: string) => {
		// The 30-day total, then the chart.
		await expect(
			volume
				.getByRole("paragraph")
				.filter({ hasText: new RegExp(`^${total}$`) }),
		).toBeVisible();
		await expect(volume.getByRole("img")).toHaveAccessibleName(
			new RegExp(`This week ${total}\\.`),
		);
	};
	const expectRecords = async () => {
		await expect(metrics).toHaveCount(2);
		await expect(metrics.first()).toContainText("25 lb × 5");
		await expect(metrics.last()).toContainText("12 reps");
	};
	await expectVolume("3,185 lb");
	await expectRecords();

	// A new profile body weight leaves the finished workout as it was.
	await send(page, "patch", "/api/user-profile", {
		bodyWeight: 250,
		bodyWeightUnit: "lb",
	});
	await dashboardPage.goto();
	await expectVolume("3,185 lb");

	// Editing the workout's own body weight updates the dashboard without a reload.
	const saveBodyWeight = async (value: string) => {
		await follow(page, "Logs");
		await logsPage.listButton.click();
		await logsPage.listCard("Pull day").click();
		const detail = logsPage.dialog("Pull day");
		await detail.getByRole("button", { name: "Edit workout" }).click();
		const form = logsPage.dialog("Edit workout");
		await form.getByRole("textbox", { name: "Body weight" }).fill(value);
		await form.getByRole("button", { name: "Save workout" }).click();
		await expect(form).toBeHidden();
		await page.keyboard.press("Escape");
		await expect(detail).toBeHidden();
		await follow(page, "Dashboard");
	};
	// 200 × 12 and 225 × 5.
	await saveBodyWeight("200");
	await expectVolume("3,525 lb");
	await expectRecords();

	// Without one, only the added 25 × 5 counts.
	await saveBodyWeight("");
	await expectVolume("125 lb");
	await expectRecords();

	await exercisesPage.goto();
	await exercisesPage.search(pullUps.name);
	await exercisesPage.historyButton(pullUps.name).click();
	const workout = exercisesPage
		.detail(pullUps.name)
		.getByRole("region", { name: "Recent sessions" })
		.getByRole("listitem")
		.filter({ hasText: "Pull day" });
	await expect(workout).toContainText("Heaviest Added Weight PR");
	await expect(workout).toContainText("Most Reps PR");
});

test("asks for a missing body weight when finishing a pull-up workout @webkit", async ({
	page,
	workoutPage,
}) => {
	const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
		name: "Pull day",
	});
	await addPullUps(page, session.id, 1);
	await workoutPage.goto();
	await logSet(workoutPage, 1, { weight: "0", reps: "10" });

	await workoutPage.clickFinishSession();
	const review = page.getByRole("dialog", { name: "Finish Workout" });
	const bodyWeight = review.getByRole("textbox", { name: "Body weight" });
	await bodyWeight.fill("0");
	await review.getByRole("button", { name: "Finish Workout" }).click();
	await expect(
		review.getByText("Enter a body weight above 0, or leave it blank."),
	).toBeVisible();

	await bodyWeight.fill("180");
	await expect(review.getByText("1,800 lb", { exact: true })).toBeVisible();
	await workoutPage.confirmFinishSession();
	await expect(page).toHaveURL("/logs");

	// The profile had none, so it has this one now, without a reload.
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
	await expect(
		page
			.getByRole("dialog", { name: "Profile", exact: true })
			.getByRole("textbox", { name: "Body weight" }),
	).toHaveValue("180");
	await expect(
		send<WorkoutSession>(page, "get", `/api/sessions/${session.id}`),
	).resolves.toMatchObject({ bodyWeight: 180, bodyWeightUnit: "lb" });
});
