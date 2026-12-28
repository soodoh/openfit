import { expect, test } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { exerciseLogger } from "@/e2e/utils/exercise-log.helper";

const NAME = "Assisted dip";

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "assisted");
});

test("sets a record for less assistance, never for more, once the exercise is assisted", async ({
	page,
	dashboardPage,
	exercisesPage,
	workoutPage,
}) => {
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

	const logSession = await exerciseLogger(page, NAME);
	await logSession("First dips", { daysAgo: 4, weight: 60, reps: 8 });
	await logSession("Easier dips", { daysAgo: 3, weight: 80, reps: 8 });
	await logSession("Harder dips", { daysAgo: 2, weight: 40, reps: 8 });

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
	// The record reads as a record; the set says its weight is assistance.
	await expect(detail.getByText("40 lb × 8")).toHaveCount(1);
	await expect(session("Harder dips")).toContainText("40 lb assist × 8");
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

	// Without a body weight, the active workout counts the set but no volume for it.
	await logSession("Today's dips", { daysAgo: 0, weight: 35, reps: 8 });
	await page.goto("/workout");
	await workoutPage.clickFinishSession();
	const review = page.getByRole("dialog", { name: "Finish Workout" });
	await expect(review.getByText("1 / 1", { exact: true })).toBeVisible();
	await expect(review.getByText("—", { exact: true })).toBeVisible();
});
