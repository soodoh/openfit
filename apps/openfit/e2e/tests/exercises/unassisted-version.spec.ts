import type { Locator, Page } from "@playwright/test";
import { expect } from "@/e2e/fixtures/base.fixture";
import type { ExercisesPage } from "@/e2e/pages/exercises.page";
import { send } from "@/e2e/utils/api.helper";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { test as catalogTest, uniqueName } from "@/e2e/utils/catalog.helper";
import { exerciseLogger } from "@/e2e/utils/exercise-log.helper";

const BAND = "Band pull-up";
const test = catalogTest.extend<{ pullUps: string }>({
	/** The name of a shared bodyweight pull-up. */
	pullUps: async ({ addSharedExercise, page }, applyFixture) => {
		const { name } = await addSharedExercise({
			name: uniqueName("Pull-up"),
			muscle: "Lats",
			loadType: "bodyweight",
		});
		await applyFixture(name);
		// Deleting an exercise that has logged sets only archives it.
		const sessions = await send<{ id: string }[]>(page, "get", "/api/sessions");
		for (const { id } of sessions) {
			await expect(await page.request.delete(`/api/sessions/${id}`)).toBeOK();
		}
	},
});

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

/** Creates the assisted exercise from the Exercises page, linked to the pull-up. */
async function createLinkedBand(
	page: Page,
	exercisesPage: ExercisesPage,
	pullUps: string,
) {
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
	await page.getByPlaceholder("Search exercises...").fill(pullUps);
	await page.getByRole("option", { name: pullUps, exact: true }).click();
	await expect(field).toHaveText(pullUps);
	await form.getByRole("button", { name: "Create exercise" }).click();
	await expect(form).toBeHidden();
}

test("links an assisted exercise to its unassisted version and moves between them everywhere @webkit", async ({
	page,
	dashboardPage,
	exercisesPage,
	workoutPage,
	pullUps,
}) => {
	await createLinkedBand(page, exercisesPage, pullUps);

	// Neither exercise has any history yet.
	await exercisesPage.search(pullUps);
	await exercisesPage.historyButton(pullUps).click();
	await expect(
		exercisesPage.detail(pullUps).getByText("No workout history yet"),
	).toBeVisible();
	await followAndReturn(page, pullUps, BAND);

	const logSession = await exerciseLogger(page, BAND);
	await logSession("Band day", { daysAgo: 2, weight: 60, reps: 8 });
	await logSession("Band day two", { daysAgo: 0, weight: 40, reps: 8 });

	await dashboardPage.goto();
	await page
		.getByRole("region", { name: "Personal records" })
		.getByRole("button", { name: new RegExp(BAND) })
		.click();
	await followAndReturn(page, BAND, pullUps);

	await workoutPage.goto();
	await workoutPage.activeWorkout
		.getByRole("button", { name: `Tools for ${BAND}` })
		.click();
	await page.getByRole("menuitem", { name: `View ${BAND} details` }).click();
	await followAndReturn(page, BAND, pullUps);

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
		detail.getByRole("button", { name: pullUps, exact: true }),
	).toHaveCount(0);
});

test("charts progress from assisted to weighted sets on both exercises @webkit", async ({
	page,
	exercisesPage,
	pullUps,
}) => {
	await createLinkedBand(page, exercisesPage, pullUps);
	const logBand = await exerciseLogger(page, BAND);
	await logBand("Heavy band", { daysAgo: 8, weight: 60, reps: 8 });
	await logBand("Light band", { daysAgo: 6, weight: 30, reps: 8 });
	const logPullUps = await exerciseLogger(page, pullUps);
	await logPullUps("No band", { daysAgo: 4, weight: 0, reps: 8 });
	await logPullUps("Belt", { daysAgo: 2, weight: 25, reps: 5 });

	const expectChart = async (name: string) => {
		const chart = exercisesPage
			.detail(name)
			.getByRole("region", { name: "Assisted to unassisted progress" });
		await expect(chart.getByRole("img")).toHaveAccessibleName(
			new RegExp(`Latest \\+25 lb × 5, ${pullUps}`),
		);
		await chart.getByText("Session values", { exact: true }).click();
		await expect(
			chart.getByRole("table", { name: "Session values" }).locator("tbody td"),
		).toHaveText([
			pullUps,
			"+25 lb × 5",
			pullUps,
			"8 reps",
			BAND,
			"30 lb assist × 8",
			BAND,
			"60 lb assist × 8",
		]);
	};

	await exercisesPage.goto();
	await exercisesPage.search(pullUps);
	await exercisesPage.historyButton(pullUps).click();
	await expectChart(pullUps);
	await exercisesPage
		.detail(pullUps)
		.getByRole("button", { name: BAND, exact: true })
		.click();
	await expectChart(BAND);
});
