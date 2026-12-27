import { expect, test } from "@/e2e/fixtures/base.fixture";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { follow } from "@/e2e/utils/journey.helper";
import type { WorkoutSession } from "@/lib/types";

const PULL_UPS = "Pullups";

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "bodyweight-workout");
	await send(page, "patch", "/api/user-profile", {
		bodyWeight: 180,
		bodyWeightUnit: "lb",
	});
});

test("counts the body weight of a pull-up workout from start to review", async ({
	page,
	dashboardPage,
	exercisesPage,
	logsPage,
	workoutPage,
}) => {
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
	const { page: found } = await send<{
		page: { id: string; name: string }[];
	}>(page, "get", `/api/exercises?search=${PULL_UPS}`);
	const pullUps = found.find(({ name }) => name === PULL_UPS);
	if (!pullUps) throw new Error(`Missing seeded exercise ${PULL_UPS}`);
	await send(page, "post", "/api/set-groups", {
		sessionId: session.id,
		exerciseId: pullUps.id,
		numSets: 2,
	});
	await workoutPage.goto();

	for (const [index, { weight, reps }] of [
		{ weight: "0", reps: "12" },
		{ weight: "25", reps: "5" },
	].entries()) {
		const set = workoutPage.activeWorkout.getByRole("group", {
			name: `set ${index + 1} for ${PULL_UPS}`,
		});
		await set.getByRole("textbox", { name: "Added weight (lb)" }).fill(weight);
		await set.getByRole("textbox", { name: "Reps" }).fill(reps);
		await set.getByRole("button", { name: /^Log / }).click();
		await expect(
			set.getByRole("button", { name: /^Logged: unmark/ }),
		).toBeVisible();
	}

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
		.getByRole("button", { name: new RegExp(PULL_UPS) })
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
	await exercisesPage.search(PULL_UPS);
	await exercisesPage.historyButton(PULL_UPS).click();
	const workout = exercisesPage
		.detail(PULL_UPS)
		.getByRole("region", { name: "Recent sessions" })
		.getByRole("listitem")
		.filter({ hasText: "Pull day" });
	await expect(workout).toContainText("Heaviest Added Weight PR");
	await expect(workout).toContainText("Most Reps PR");
});
