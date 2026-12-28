import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { exerciseLogger } from "@/e2e/utils/exercise-log.helper";

const BAND = "Band pull-up";
const PULL_UPS = "Pullups";

test.beforeEach(async ({ page, baseURL }) => {
	await registerFreshUser(page, baseURL, "unassisted-version");
});

/** From an open exercise, follows its link to `to` on History, then goes back. */
async function followAndReturn(page: Page, from: string, to: string) {
	const exercise = (name: string) =>
		page.getByRole("dialog", { name, exact: true });
	const historyTab = (dialog: Locator) =>
		dialog.getByRole("tab", { name: "History" });

	await historyTab(exercise(from)).click();
	await exercise(from).getByRole("button", { name: to, exact: true }).click();
	await expect(historyTab(exercise(to))).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await expect(
		exercise(to).getByRole("button", { name: from, exact: true }),
	).toBeVisible();

	await exercise(to)
		.getByRole("button", { name: `Back to ${from}` })
		.click();
	await expect(historyTab(exercise(from))).toHaveAttribute(
		"aria-selected",
		"true",
	);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
}

test("links an assisted exercise to its unassisted version and moves between them everywhere @webkit", async ({
	page,
	dashboardPage,
	exercisesPage,
	workoutPage,
}) => {
	await exercisesPage.goto();
	await exercisesPage.newExerciseButton.click();
	const form = page.getByRole("dialog", { name: "New custom exercise" });
	await form.getByRole("textbox", { name: "Name (required)" }).fill(BAND);
	await form.getByRole("combobox", { name: "Category (required)" }).click();
	await page.getByRole("option", { name: "Strength", exact: true }).click();
	await form.getByRole("combobox", { name: "Load type" }).click();
	await page.getByRole("option", { name: "Assisted", exact: true }).click();
	await form
		.getByRole("group", { name: "Primary muscles (required)" })
		.getByRole("button", { name: "Lats", exact: true })
		.click();

	const field = form.getByRole("combobox", { name: "Unassisted version" });
	await field.click();
	await page.getByPlaceholder("Search exercises...").fill(PULL_UPS);
	await page.getByRole("option", { name: PULL_UPS, exact: true }).click();
	await expect(field).toHaveText(PULL_UPS);
	await form.getByRole("button", { name: "Create exercise" }).click();
	await expect(form).toBeHidden();

	// Neither exercise has any history yet.
	await exercisesPage.search(PULL_UPS);
	await exercisesPage.historyButton(PULL_UPS).click();
	await expect(
		exercisesPage.detail(PULL_UPS).getByText("No workout history yet"),
	).toBeVisible();
	await followAndReturn(page, PULL_UPS, BAND);

	const logSession = await exerciseLogger(page, BAND);
	await logSession("Band day", { daysAgo: 2, weight: 60, reps: 8 });
	await logSession("Band day two", { daysAgo: 0, weight: 40, reps: 8 });

	await dashboardPage.goto();
	await page
		.getByRole("region", { name: "Personal records" })
		.getByRole("button", { name: new RegExp(BAND) })
		.click();
	await followAndReturn(page, BAND, PULL_UPS);

	await workoutPage.goto();
	await workoutPage.activeWorkout
		.getByRole("button", { name: `Tools for ${BAND}` })
		.click();
	await page.getByRole("menuitem", { name: `View ${BAND} details` }).click();
	await followAndReturn(page, BAND, PULL_UPS);

	// Clearing the link removes it from both exercises.
	await exercisesPage.goto();
	await exercisesPage.search(BAND);
	await exercisesPage.row(BAND).click();
	await exercisesPage
		.detail(BAND)
		.getByRole("button", { name: "Edit exercise" })
		.click();
	const edit = page.getByRole("dialog", { name: "Edit custom exercise" });
	await edit.getByRole("combobox", { name: "Unassisted version" }).click();
	await page.getByRole("option", { name: "None", exact: true }).click();
	await edit.getByRole("button", { name: "Save changes" }).click();
	const detail = exercisesPage.detail(BAND);
	await detail.getByRole("tab", { name: "History" }).click();
	await expect(detail.getByText("Band day", { exact: true })).toBeVisible();
	await expect(
		detail.getByRole("button", { name: PULL_UPS, exact: true }),
	).toHaveCount(0);
});
