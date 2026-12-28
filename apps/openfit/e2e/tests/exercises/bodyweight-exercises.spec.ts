import { expect, test } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { exerciseLogger } from "@/e2e/utils/exercise-log.helper";

const NAME = "Towel pull-up";

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "bodyweight");
});

test("sets records for most reps and heaviest added weight on a bodyweight exercise", async ({
	page,
	dashboardPage,
	exercisesPage,
}) => {
	await exercisesPage.goto();
	await exercisesPage.newExerciseButton.click();
	const form = page.getByRole("dialog", { name: "New custom exercise" });
	await form.getByRole("textbox", { name: "Name (required)" }).fill(NAME);
	await form.getByRole("combobox", { name: "Category (required)" }).click();
	await page.getByRole("option", { name: "Strength", exact: true }).click();
	const loadType = form.getByRole("combobox", { name: "Load type" });
	await loadType.click();
	await page.getByRole("option", { name: "Bodyweight", exact: true }).click();
	await expect(loadType).toHaveAccessibleDescription(
		/only the weight you add.*full body weight.*pull-ups and dips/,
	);
	await form
		.getByRole("group", { name: "Primary muscles (required)" })
		.getByRole("button", { name: "Lats", exact: true })
		.click();
	await form.getByRole("button", { name: "Create exercise" }).click();
	await expect(form).toBeHidden();

	const logSession = await exerciseLogger(page, NAME);
	const metrics = page
		.getByRole("region", { name: "Personal records" })
		.getByRole("button", { name: new RegExp(NAME) })
		.locator("[data-record-metric]");
	const workout = (name: string) =>
		dashboardPage.recentWorkouts.getByRole("button", {
			name: new RegExp(name),
		});

	// Plain sets alone set only the most reps record.
	await logSession("First pull-ups", { daysAgo: 6, weight: 0, reps: 8 });
	await logSession("More pull-ups", { daysAgo: 5, weight: 0, reps: 12 });
	await dashboardPage.goto();
	await expect(metrics).toHaveCount(1);
	await expect(metrics).toContainText("Most reps");
	await expect(metrics).toContainText("12 reps");
	await expect(workout("More pull-ups")).toContainText("1 PR");
	await expect(workout("First pull-ups")).not.toContainText("PR");

	await logSession("Weighted pull-ups", { daysAgo: 4, weight: 25, reps: 5 });
	await logSession("Stronger pull-ups", { daysAgo: 3, weight: 25, reps: 8 });
	await dashboardPage.goto();
	await expect(metrics).toHaveCount(2);
	await expect(metrics.first()).toContainText("Heaviest added weight");
	await expect(metrics.first()).toContainText("25 lb × 8");
	await expect(metrics.last()).toContainText("12 reps");
	await expect(workout("Weighted pull-ups")).toContainText("1 PR");
	await expect(workout("Stronger pull-ups")).toContainText("1 PR");

	await exercisesPage.goto();
	await exercisesPage.search(NAME);
	await exercisesPage.historyButton(NAME).click();
	const detail = exercisesPage.detail(NAME);
	const session = (name: string) =>
		detail
			.getByRole("region", { name: "Recent sessions" })
			.getByRole("listitem")
			.filter({ hasText: name });
	await expect(
		detail.getByText("Heaviest Added Weight", { exact: true }),
	).toBeVisible();
	await expect(detail.getByText("Most Reps", { exact: true })).toBeVisible();
	await expect(session("Stronger pull-ups")).toContainText(
		"Heaviest Added Weight PR",
	);
	await expect(session("More pull-ups")).toContainText("Most Reps PR");
	await expect(session("Weighted pull-ups")).not.toContainText("PR");
	await expect(detail.getByText(/1RM|Max Weight|Set Volume/)).toHaveCount(0);

	// One session can hold both records, and still counts the exercise once.
	await logSession("Best pull-ups", { daysAgo: 2, weight: 25, reps: 12 });
	await dashboardPage.goto();
	await expect(workout("Best pull-ups")).toContainText("1 PR");
	await expect(metrics.last()).toContainText("12 reps (+25 lb)");
	await exercisesPage.goto();
	await exercisesPage.search(NAME);
	await exercisesPage.historyButton(NAME).click();
	await expect(session("Best pull-ups")).toContainText(
		"Heaviest Added Weight PR",
	);
	await expect(session("Best pull-ups")).toContainText("Most Reps PR");
	await expect(session("More pull-ups")).not.toContainText("PR");
});
