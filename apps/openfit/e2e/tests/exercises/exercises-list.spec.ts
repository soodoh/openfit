import { randomUUID } from "node:crypto";
import { expect } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import {
	test as catalogTest,
	pickEquipment,
	uniqueName,
} from "@/e2e/utils/catalog.helper";
import { expectSeparateTargets } from "@/e2e/utils/journey.helper";

/**
 * Exercises library journeys. Signed-in journeys register their own user, so history and
 * custom exercises start empty and never touch the shared account.
 */
const test = catalogTest.extend<{ press: { name: string; equipment: string } }>(
	{
		/** A shared chest press, on equipment the instance already has. */
		press: async ({ addSharedExercise, request }, applyFixture) => {
			const [equipment] = await pickEquipment(request, 1);
			const { name } = await addSharedExercise({
				name: uniqueName("Press"),
				equipmentId: equipment.id,
				instructions: ["Press the weight up.", "Lower it under control."],
			});
			await applyFixture({ name, equipment: equipment.name });
		},
	},
);

test.describe("Exercises as a guest", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test("searches, filters and reads Overview without personal controls", async ({
		page,
		exercisesPage,
		press,
	}) => {
		await exercisesPage.goto();
		await expect(exercisesPage.results).toBeVisible();
		await expect(exercisesPage.resultsHeading).toHaveText(
			/^\d+ exercises shown, more load as you scroll$/,
		);
		await expect(exercisesPage.newExerciseButton).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: /^History for / }),
		).toHaveCount(0);

		await exercisesPage.search(press.name);
		await exercisesPage.selectFilter("Muscle", "Chest");
		await exercisesPage.selectFilter("Equipment", press.equipment);
		await expect(exercisesPage.searchInput).toHaveValue(press.name);
		await expect(page.getByRole("combobox", { name: "Gym" })).toHaveCount(0);

		const row = exercisesPage.row(press.name);
		await expect(row).toHaveAccessibleDescription(
			`Chest · ${press.equipment} · Beginner`,
		);
		await row.click();
		const detail = exercisesPage.detail(press.name);
		await expect(detail).toBeVisible();
		await expect(detail.getByText("Compound", { exact: true })).toBeVisible();
		await expect(detail.getByRole("tab")).toHaveCount(0);
		await expect(
			detail.getByRole("button", { name: "Edit exercise" }),
		).toHaveCount(0);
		await detail.getByRole("button", { name: "Close", exact: true }).click();
		await expect(detail).toBeHidden();
		await expect(row).toBeFocused();
	});

	test("stops asking for a further page that fails until it is retried", async ({
		page,
		exercisesPage,
	}) => {
		let requests = 0;
		const nextPage = (url: URL) =>
			url.pathname === "/api/exercises" && url.searchParams.has("cursor");
		await page.route(nextPage, (route) => {
			requests += 1;
			return route.fulfill({ status: 500 });
		});
		await exercisesPage.goto();
		const rows = exercisesPage.results.getByRole("listitem");
		await expect(rows).toHaveCount(20);

		await rows.last().scrollIntoViewIfNeeded();
		const failed = page.getByText("Could not load more exercises.");
		await expect(failed).toBeVisible({ timeout: 15_000 });
		// The first request and its three retries
		expect(requests).toBe(4);

		// Takes the end of the list out of view and back
		await exercisesPage.pageHeading.scrollIntoViewIfNeeded();
		await expect(failed).not.toBeInViewport();
		await failed.scrollIntoViewIfNeeded();
		await expect(failed).toBeInViewport();
		await expect(rows).toHaveCount(20);

		await page.unroute(nextPage);
		const retried = page.waitForResponse((response) =>
			nextPage(new URL(response.url())),
		);
		await page
			.getByRole("button", { name: "Retry loading more exercises" })
			.click();
		expect((await retried).ok()).toBe(true);
		expect(requests).toBe(4);
		await expect(failed).toBeHidden();
		await expect(rows.nth(20)).toBeVisible();
	});
});

test.describe("Exercises when signed in", () => {
	test.beforeEach(async ({ page, baseURL }) => {
		await registerFreshUser(page, baseURL, "exercises");
	});

	test("says the session could not be checked and signs in on retry", async ({
		page,
		exercisesPage,
		press,
	}) => {
		let failing = true;
		await page.route("**/api/auth/get-session**", (route) =>
			failing ? route.fulfill({ status: 500 }) : route.continue(),
		);
		await exercisesPage.goto();
		await expect(exercisesPage.results).toBeVisible();
		const message = page.getByText("Could not check your session.");
		await expect(message).toBeVisible();
		await expect(exercisesPage.newExerciseButton).toHaveCount(0);

		await exercisesPage.search(press.name);
		await exercisesPage.row(press.name).click();
		const detail = exercisesPage.detail(press.name);
		await expect(
			detail.getByText("Could not check your session."),
		).toBeVisible();
		await expect(
			detail.getByRole("heading", { name: "Instructions" }),
		).toBeVisible();
		await expect(detail.getByRole("tab")).toHaveCount(0);

		failing = false;
		const retry = detail.getByRole("button", { name: "Retry session check" });
		await retry.press("Enter");
		await expect(detail.getByRole("tab", { name: "Overview" })).toBeFocused();
		await expect(retry).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(message).toHaveCount(0);
		await expect(exercisesPage.newExerciseButton).toBeVisible();
	});

	test("keeps the search while filters are applied, removed and cleared", async ({
		exercisesPage,
		press,
	}) => {
		await exercisesPage.goto();
		await exercisesPage.search(press.name);
		await exercisesPage.selectFilter("Muscle", "Chest");
		await exercisesPage.selectFilter("Equipment", press.equipment);
		await expect(exercisesPage.row(press.name)).toBeVisible();

		const sheet = await exercisesPage.usesFilterSheet();
		if (sheet) {
			await expect(exercisesPage.filtersButton).toHaveAccessibleName(
				"Filters, 2 applied",
			);
			await expect(exercisesPage.filtersButton).toBeFocused();
		}
		await exercisesPage
			.removeFilterButton("Equipment", press.equipment)
			.click();
		await expect(
			exercisesPage.removeFilterButton("Muscle", "Chest"),
		).toBeFocused();
		await expect(exercisesPage.searchInput).toHaveValue(press.name);
		if (sheet) {
			await expect(exercisesPage.filtersButton).toHaveAccessibleName(
				"Filters, 1 applied",
			);
		}

		await exercisesPage.search("zz-no-such-exercise");
		await expect(exercisesPage.noMatches).toBeVisible();
		await exercisesPage.page
			.getByRole("button", { name: "Clear filters", exact: true })
			.click();
		await expect(exercisesPage.appliedFilters).toHaveCount(0);
		await expect(exercisesPage.searchInput).toHaveValue("zz-no-such-exercise");
		await expect(exercisesPage.searchInput).toBeFocused();
		await exercisesPage.page
			.getByRole("button", { name: "Clear search", exact: true })
			.last()
			.click();
		await expect(exercisesPage.searchInput).toHaveValue("");
		await expect(exercisesPage.results).toBeVisible();
	});

	test("lists nothing for a gym until its equipment loads", async ({
		page,
		exercisesPage,
	}) => {
		const lookup = await page.request.get("/api/lookups/equipment");
		await expect(lookup).toBeOK();
		const [equipment] = (await lookup.json()) as Array<{ id: string }>;
		const created = await page.request.post("/api/gyms", {
			data: { name: "Club", equipmentIds: [equipment.id] },
		});
		await expect(created).toBeOK();
		const { id } = (await created.json()) as { id: string };
		const gymRequest = `**/api/gyms/${id}`;
		await page.route(gymRequest, (route) => route.fulfill({ status: 500 }));
		await exercisesPage.goto();
		await expect(exercisesPage.results).toBeVisible();

		await exercisesPage.selectFilter("Gym", "Club");
		const failed = page.getByText("Could not load the gym's equipment.");
		await expect(failed).toBeVisible({ timeout: 15_000 });
		await expect(exercisesPage.results).toBeHidden();

		await page.unroute(gymRequest);
		const filtered = page.waitForRequest((request) =>
			request.url().includes(`equipmentIds=${equipment.id}`),
		);
		await page.getByRole("button", { name: "Retry loading equipment" }).click();
		await filtered;
		await expect(failed).toBeHidden();
		await expect(exercisesPage.resultsHeading).toHaveText(/^\d+ exercise/);
		await expect(exercisesPage.searchInput).toBeFocused();
	});

	test("opens History directly from its own action and returns focus to it", async ({
		page,
		exercisesPage,
		press,
	}) => {
		await exercisesPage.goto();
		await exercisesPage.search(press.name);
		const history = exercisesPage.historyButton(press.name);
		await history.click();
		const detail = exercisesPage.detail(press.name);
		await expect(detail.getByRole("tab", { name: "History" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(detail.getByText("No workout history yet")).toBeVisible();
		await detail.getByRole("tab", { name: "Overview" }).click();
		await expect(
			detail.getByRole("heading", { name: "Instructions" }),
		).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(detail).toBeHidden();
		await expect(history).toBeFocused();

		const row = exercisesPage.row(press.name);
		await row.click();
		await expect(detail.getByRole("tab", { name: "Overview" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await detail.getByRole("button", { name: "Close", exact: true }).click();
		await expect(row).toBeFocused();
	});

	test("creates, edits and deletes a custom exercise", async ({
		page,
		exercisesPage,
	}) => {
		const name = `Landmine press ${randomUUID().slice(0, 8)}`;
		const renamed = `${name} (half-kneeling)`;
		await exercisesPage.goto();
		await exercisesPage.newExerciseButton.click();
		const form = page.getByRole("dialog", { name: "New custom exercise" });
		await form.getByRole("button", { name: "Create exercise" }).click();
		const nameField = form.getByRole("textbox", { name: "Name (required)" });
		await expect(nameField).toBeFocused();
		await expect(nameField).toHaveAccessibleDescription("Enter a name.");

		await nameField.fill(name);
		await page.keyboard.press("Escape");
		await expect(form).toBeVisible();
		await form.getByRole("combobox", { name: "Category (required)" }).click();
		await page.getByRole("option", { name: "Strength", exact: true }).click();
		await expect(
			form.getByRole("combobox", { name: "Category (required)" }),
		).toHaveText("Strength");
		// The sheet itself never scrolls, so its title stays in view.
		await expect(
			form.getByRole("heading", { name: "New custom exercise" }),
		).toBeInViewport();
		const shoulders = form
			.getByRole("group", { name: "Primary muscles (required)" })
			.getByRole("button", { name: "Shoulders", exact: true });
		await shoulders.click();
		await expect(shoulders).toHaveAttribute("aria-pressed", "true");
		await form.getByRole("button", { name: "Create exercise" }).click();
		await expect(form).toBeHidden();
		await expect(exercisesPage.newExerciseButton).toBeFocused();

		await exercisesPage.search(name);
		const row = exercisesPage.row(name);
		await expect(row).toHaveAccessibleDescription(
			"Shoulders · Bodyweight · Beginner Custom",
		);
		await row.click();
		const detail = exercisesPage.detail(name);
		await detail.getByRole("button", { name: "Edit exercise" }).click();
		const edit = page.getByRole("dialog", { name: "Edit custom exercise" });
		await expect(edit.getByRole("combobox", { name: "Force" })).toBeVisible();
		await edit.getByRole("textbox", { name: "Name (required)" }).fill(renamed);
		await edit.getByRole("button", { name: "Save changes" }).click();
		const renamedDetail = exercisesPage.detail(renamed);
		await expect(renamedDetail).toBeVisible();
		await expect(
			renamedDetail.getByRole("button", { name: "Edit exercise" }),
		).toBeFocused();

		await renamedDetail.getByRole("button", { name: "Delete" }).click();
		const confirm = page.getByRole("dialog", { name: `Delete ${renamed}?` });
		await expect(
			confirm.getByText(`removes ${renamed} from your library`),
		).toBeVisible();
		await confirm.getByRole("button", { name: "Cancel" }).click();
		await expect(
			renamedDetail.getByRole("button", { name: "Delete", exact: true }),
		).toBeFocused();
		await renamedDetail
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await confirm.getByRole("button", { name: "Delete exercise" }).click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(exercisesPage.searchInput).toBeFocused();
		await exercisesPage.search(renamed);
		await expect(exercisesPage.noMatches).toBeVisible();
	});

	test("deleting an exercise in use removes it from the library but not from the workout", async ({
		page,
		exercisesPage,
	}) => {
		const name = `Landmine press ${randomUUID().slice(0, 8)}`;
		const lookup = async (type: "categories" | "muscle-groups") => {
			const response = await page.request.get(`/api/lookups/${type}`);
			await expect(response).toBeOK();
			return (await response.json()) as Array<{ id: string }>;
		};
		const [category] = await lookup("categories");
		const [muscleGroup] = await lookup("muscle-groups");
		const post = async (url: string, data: object) => {
			const response = await page.request.post(url, { data });
			await expect(response).toBeOK();
			return (await response.json()) as { id: string };
		};
		const exercise = await post("/api/exercises", {
			name,
			level: "beginner",
			categoryId: category.id,
			primaryMuscleIds: [muscleGroup.id],
		});
		const session = await post("/api/sessions", { name: "Push day" });
		await post("/api/set-groups", {
			sessionId: session.id,
			exerciseId: exercise.id,
			numSets: 1,
		});

		await exercisesPage.goto();
		await exercisesPage.search(name);
		await exercisesPage.row(name).click();
		await exercisesPage
			.detail(name)
			.getByRole("button", { name: "Delete" })
			.click();
		await page
			.getByRole("dialog", { name: `Delete ${name}?` })
			.getByRole("button", { name: "Delete exercise" })
			.click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(exercisesPage.noMatches).toBeVisible();

		await page.goto("/workout");
		await expect(page.getByText(name).first()).toBeVisible();
	});
});

test.describe("Exercises on a touch screen", { tag: "@webkit" }, () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test.beforeEach(async ({ page, baseURL }) => {
		await registerFreshUser(page, baseURL, "exercises-touch");
	});

	test("applies and clears filters from the phone sheet without losing the search", async ({
		exercisesPage,
	}) => {
		await exercisesPage.goto();
		await exercisesPage.search("press");
		await expect(exercisesPage.filterRail).toBeHidden();
		await exercisesPage.filtersButton.click();
		const sheet = exercisesPage.filterSheet;
		await sheet.getByRole("combobox", { name: "Level", exact: true }).click();
		await exercisesPage.page
			.getByRole("option", { name: "Beginner", exact: true })
			.click();
		await sheet.getByRole("button", { name: "Apply filters" }).click();
		await expect(sheet).toBeHidden();
		await expect(exercisesPage.filtersButton).toHaveAccessibleName(
			"Filters, 1 applied",
		);
		await expect(exercisesPage.filtersButton).toBeFocused();
		await expect(
			exercisesPage.removeFilterButton("Level", "Beginner"),
		).toBeVisible();

		await exercisesPage.filtersButton.click();
		await sheet.getByRole("button", { name: "Clear all" }).click();
		await expect(
			sheet.getByRole("combobox", { name: "Level", exact: true }),
		).toHaveText("All levels");
		await sheet.getByRole("button", { name: "Apply filters" }).click();
		await expect(exercisesPage.filtersButton).toHaveAccessibleName("Filters");
		await expect(exercisesPage.appliedFilters).toHaveCount(0);
		await expect(exercisesPage.searchInput).toHaveValue("press");
	});

	test("keeps row, History and browse controls at least 44px and apart", async ({
		page,
		exercisesPage,
		press,
	}) => {
		await exercisesPage.goto();
		await exercisesPage.search(press.name);
		await expect(exercisesPage.row(press.name)).toBeVisible();
		await expectSeparateTargets([
			exercisesPage.newExerciseButton,
			exercisesPage.filtersButton,
			page.getByRole("button", { name: "Clear search" }),
			exercisesPage.row(press.name),
			exercisesPage.historyButton(press.name),
		]);

		// Touch-capable wider layouts keep the rail and the same separate row actions.
		await page.setViewportSize({ width: 1024, height: 768 });
		await expect(exercisesPage.filterRail).toBeVisible();
		await expectSeparateTargets([
			exercisesPage.newExerciseButton,
			exercisesPage.filterRail.getByRole("combobox", { name: "Equipment" }),
			exercisesPage.row(press.name),
			exercisesPage.historyButton(press.name),
		]);
	});
});
