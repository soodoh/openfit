import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";

export type ExerciseFilter =
	| "Gym"
	| "Equipment"
	| "Muscle"
	| "Category"
	| "Level";

/**
 * Page object for the Exercises library. Locators use accessible roles and names scoped to the
 * results list, the filter rail or sheet, and the exercise dialog.
 */
export class ExercisesPage extends BasePage {
	readonly pageHeading: Locator;
	readonly searchInput: Locator;
	readonly results: Locator;
	readonly resultsHeading: Locator;
	readonly filterRail: Locator;
	readonly filtersButton: Locator;
	readonly filterSheet: Locator;
	readonly appliedFilters: Locator;
	readonly newExerciseButton: Locator;
	readonly emptyLibrary: Locator;
	readonly noMatches: Locator;

	constructor(page: Page) {
		super(page);
		this.pageHeading = page.getByRole("heading", {
			name: "Exercises",
			exact: true,
		});
		this.searchInput = page.getByRole("searchbox", {
			name: "Search exercises",
		});
		this.results = page.getByRole("list", { name: "Exercises", exact: true });
		this.resultsHeading = page.locator("#exercise-results-heading");
		this.filterRail = page.getByRole("complementary", { name: "Filters" });
		this.filtersButton = page.getByRole("button", { name: /^Filters/ });
		this.filterSheet = page.getByRole("dialog", { name: "Filters" });
		this.appliedFilters = page.getByRole("group", { name: "Applied filters" });
		this.newExerciseButton = page.getByRole("button", {
			name: "New exercise",
		});
		this.emptyLibrary = page.getByRole("heading", {
			name: "No exercises available",
		});
		this.noMatches = page.getByRole("heading", {
			name: "No matching exercises",
		});
	}

	async goto(): Promise<void> {
		await this.navigateTo("/exercises");
		await this.waitForExercisesReady();
	}

	/** Wait for the first page of results (or an empty state) instead of a fixed delay. */
	async waitForExercisesReady(): Promise<void> {
		await expect(this.pageHeading).toBeVisible({ timeout: 15_000 });
		await expect(this.resultsHeading).not.toHaveText("Loading exercises");
	}

	async search(query: string): Promise<void> {
		await this.searchInput.fill(query);
		await this.waitForExercisesReady();
	}

	/** The main row button, which opens Overview. */
	row(name: string): Locator {
		return this.results.getByRole("button", { name, exact: true });
	}

	historyButton(name: string): Locator {
		return this.results.getByRole("button", {
			name: `History for ${name}`,
			exact: true,
		});
	}

	detail(name: string): Locator {
		return this.page.getByRole("dialog", { name, exact: true });
	}

	/** Phones use the Filters sheet; wider layouts the always-visible rail. */
	async usesFilterSheet(): Promise<boolean> {
		return this.filtersButton.isVisible();
	}

	/** Choose one filter value through the rail, or apply it through the sheet. */
	async selectFilter(filter: ExerciseFilter, option: string): Promise<void> {
		const sheet = await this.usesFilterSheet();
		if (sheet) await this.filtersButton.click();
		const scope = sheet ? this.filterSheet : this.filterRail;
		await scope.getByRole("combobox", { name: filter, exact: true }).click();
		await this.page.getByRole("option", { name: option, exact: true }).click();
		if (sheet) {
			await this.filterSheet
				.getByRole("button", { name: "Apply filters" })
				.click();
			await expect(this.filterSheet).toBeHidden();
		}
		await this.waitForExercisesReady();
	}

	removeFilterButton(filter: ExerciseFilter, value: string): Locator {
		return this.appliedFilters.getByRole("button", {
			name: `Remove ${filter} filter: ${value}`,
		});
	}
}

export default ExercisesPage;
