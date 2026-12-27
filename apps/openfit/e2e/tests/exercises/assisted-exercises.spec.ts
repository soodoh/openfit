import { expect, test } from "@/e2e/fixtures/base.fixture";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutSession } from "@/lib/types";

type Named = { id: string; name: string };

const NAME = "Assisted dip";
const DAY_MS = 24 * 60 * 60_000;

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "assisted");
});

test("sets a record for less assistance, never for more, once the exercise is assisted", async ({
	page,
	dashboardPage,
	exercisesPage,
	workoutPage,
}) => {
	const units = await send<{ repetitionUnits: Named[]; weightUnits: Named[] }>(
		page,
		"get",
		"/api/lookups/units",
	);
	const unitId = (list: Named[], name: string) => {
		const unit = list.find((entry) => entry.name === name);
		if (!unit) throw new Error(`Missing seeded unit ${name}`);
		return unit.id;
	};
	const weightUnitId = unitId(units.weightUnits, "lb");
	const repetitionUnitId = unitId(units.repetitionUnits, "Repetitions");
	await send(page, "patch", "/api/user-profile", {
		defaultWeightUnitId: weightUnitId,
	});

	await exercisesPage.goto();
	await exercisesPage.newExerciseButton.click();
	const form = page.getByRole("dialog", { name: "New custom exercise" });
	await form.getByRole("textbox", { name: "Name (required)" }).fill(NAME);
	await form.getByRole("combobox", { name: "Category (required)" }).click();
	await page.getByRole("option", { name: "Strength", exact: true }).click();
	await form
		.getByRole("group", { name: "Primary muscles (required)" })
		.getByRole("button", { name: "Triceps", exact: true })
		.click();
	await form.getByRole("button", { name: "Create exercise" }).click();
	await expect(form).toBeHidden();

	const {
		page: [exercise],
	} = await send<{ page: Named[] }>(
		page,
		"get",
		`/api/exercises?search=${encodeURIComponent(NAME)}`,
	);
	/** Logs 8 reps of the exercise in a session, finished unless it is the current one. */
	const logSession = async (name: string, daysAgo: number, weight: number) => {
		const startTime = Date.now() - daysAgo * DAY_MS;
		const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
			name,
			startTime,
			...(daysAgo > 0 && { endTime: startTime + 45 * 60_000 }),
		});
		const { setGroups } = await send<WorkoutSession>(
			page,
			"post",
			"/api/set-groups",
			{ sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
		);
		await send(page, "patch", `/api/sets/${setGroups[0].sets[0].id}`, {
			completed: true,
			reps: 8,
			weight,
			weightUnitId,
			repetitionUnitId,
		});
	};
	await logSession("First dips", 4, 60);
	await logSession("Easier dips", 3, 80);
	await logSession("Harder dips", 2, 40);

	// Still an external load, so the most assistance looks like the best lift.
	await exercisesPage.goto();
	await exercisesPage.search(NAME);
	await exercisesPage.historyButton(NAME).click();
	const detail = exercisesPage.detail(NAME);
	const session = (name: string) =>
		detail
			.getByRole("region", { name: "Recent sessions" })
			.getByRole("listitem")
			.filter({ hasText: name });
	await expect(session("Easier dips")).toContainText("Est. 1RM PR");

	await detail.getByRole("tab", { name: "Overview" }).click();
	await detail.getByRole("button", { name: "Edit exercise" }).click();
	const edit = page.getByRole("dialog", { name: "Edit custom exercise" });
	const loadType = edit.getByRole("combobox", { name: "Load type" });
	await expect(loadType).toHaveText("External Load");
	await loadType.click();
	await page.getByRole("option", { name: "Assisted", exact: true }).click();
	await expect(loadType).toHaveAccessibleDescription(/Less is better/);
	await edit.getByRole("button", { name: "Save changes" }).click();

	await detail.getByRole("tab", { name: "History" }).click();
	await expect(session("Harder dips")).toContainText("Least Assistance PR");
	await expect(session("Easier dips")).not.toContainText("PR");
	await expect(detail.getByText("40 lb × 8")).toHaveCount(2);
	await expect(detail.getByText(/1RM|Max Weight|Set Volume/)).toHaveCount(0);

	await dashboardPage.goto();
	const workout = (name: string) =>
		dashboardPage.recentWorkouts.getByRole("button", {
			name: new RegExp(name),
		});
	await expect(workout("Harder dips")).toContainText("1 PR");
	await expect(workout("Easier dips")).not.toContainText("PR");
	const metrics = page
		.getByRole("region", { name: "Personal records" })
		.getByRole("button", { name: new RegExp(NAME) })
		.locator("[data-record-metric]");
	await expect(metrics).toHaveCount(1);
	await expect(metrics).toContainText("Least assistance");
	await expect(metrics).toContainText("40 lb × 8");

	// The active workout counts the set, but not its assistance as volume.
	await logSession("Today's dips", 0, 35);
	await page.goto("/workout");
	await workoutPage.clickFinishSession();
	const review = page.getByRole("dialog", { name: "Finish Workout" });
	await expect(review.getByText("1 / 1", { exact: true })).toBeVisible();
	await expect(review.getByText("—", { exact: true })).toBeVisible();
});
