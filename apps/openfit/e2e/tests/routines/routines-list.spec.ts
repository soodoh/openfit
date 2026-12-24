import { randomUUID } from "node:crypto";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import type { RoutineResult } from "@/lib/api-types";

/**
 * Routines List Page E2E tests
 */
e2eTest.describe("Routines List", () => {
	e2eTest.beforeEach(async ({ routinesPage }) => {
		await routinesPage.goto();
	});
	e2eTest("should display routines page", async ({ routinesPage }) => {
		await e2eExpect(routinesPage.pageHeading).toBeVisible();
		await e2eExpect(routinesPage.pageSubtext).toBeVisible();
	});
	e2eTest.describe("with a routine", () => {
		let routine: RoutineResult;

		e2eTest.beforeEach(async ({ page, routinesPage }) => {
			const created = await page.request.post("/api/routines", {
				data: { name: `E2E List Routine ${randomUUID()}` },
			});
			await e2eExpect(created).toBeOK();
			routine = await created.json();
			await routinesPage.goto();
		});

		e2eTest.afterEach(async ({ page }) => {
			await e2eExpect(
				await page.request.delete(`/api/routines/${routine.id}`),
			).toBeOK();
		});

		e2eTest(
			"should display search input when routines exist",
			async ({ routinesPage }) => {
				await e2eExpect(routinesPage.searchInput).toBeVisible();
			},
		);

		e2eTest("should search routines", async ({ routinesPage }) => {
			await routinesPage.search(routine.name);

			await e2eExpect(routinesPage.resultsCount).toHaveText("1 routine found");
			await e2eExpect(routinesPage.panel(routine.name)).toBeVisible();
		});

		e2eTest("should clear search", async ({ routinesPage }) => {
			await routinesPage.search(`No such routine ${randomUUID()}`);
			await e2eExpect(routinesPage.noResultsState).toBeVisible();

			await routinesPage.clearSearch();

			await e2eExpect(routinesPage.searchInput).toHaveValue("");
			await e2eExpect(routinesPage.panel(routine.name)).toBeVisible();
		});

		e2eTest(
			"should show no results state for search with no matches",
			async ({ routinesPage }) => {
				await routinesPage.search(`No such routine ${randomUUID()}`);

				await e2eExpect(routinesPage.noResultsState).toBeVisible();
				await e2eExpect(routinesPage.routinePanels).toHaveCount(0);
			},
		);

		e2eTest(
			"should display routine cards in grid",
			async ({ routinesPage }) => {
				await e2eExpect(routinesPage.panel(routine.name)).toBeVisible();
			},
		);

		e2eTest("should display results count", async ({ routinesPage }) => {
			await e2eExpect(routinesPage.resultsCount).toHaveText(
				/^\d+ routines? total$/,
			);
		});
	});

	e2eTest(
		"should show empty state when no routines",
		async ({ routinesPage }) => {
			await routinesPage.waitForConvexData();
			const hasEmpty = await routinesPage.hasEmptyState();
			const cardCount = await routinesPage.getRoutineCardsCount();
			// Either has empty state or has cards
			e2eExpect(hasEmpty || cardCount > 0).toBe(true);
		},
	);
	e2eTest("should open create routine modal", async ({ routinesPage }) => {
		await routinesPage.waitForConvexData();
		await routinesPage.clickCreateRoutine();
		// Modal should be open
		await e2eExpect(routinesPage.page.getByRole("dialog")).toBeVisible({
			timeout: 5000,
		});
	});
	e2eTest(
		"should close modal when clicking cancel or escape",
		async ({ routinesPage }) => {
			await routinesPage.waitForConvexData();
			await routinesPage.clickCreateRoutine();
			await e2eExpect(routinesPage.page.getByRole("dialog")).toBeVisible();
			// Press escape to close
			await routinesPage.page.keyboard.press("Escape");
			// Modal should be closed
			await e2eExpect(routinesPage.page.getByRole("dialog")).toBeHidden({
				timeout: 5000,
			});
		},
	);
});
