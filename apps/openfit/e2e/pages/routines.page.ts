import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";
/**
 * Page object for the Routines library and its builder
 */
export class RoutinesPage extends BasePage {
	readonly pageHeading: Locator;
	readonly pageSubtext: Locator;
	readonly searchInput: Locator;
	readonly createRoutineButton: Locator;
	readonly routinePanels: Locator;
	readonly emptyState: Locator;
	readonly noResultsState: Locator;
	readonly resultsCount: Locator;
	readonly activeWorkoutNote: Locator;
	constructor(page: Page) {
		super(page);
		this.pageHeading = page.getByRole("heading", {
			name: /^routines$/i,
			level: 1,
		});
		this.pageSubtext = page.getByText(
			/manage your workout routines and training schedules/i,
		);
		this.searchInput = page.getByRole("searchbox", { name: "Search routines" });
		this.createRoutineButton = page.getByRole("button", {
			name: /new routine|create .*routine/i,
		});
		this.routinePanels = page.getByRole("article");
		this.emptyState = page.getByText(/no routines yet/i);
		this.noResultsState = page.getByText(/no routines found/i);
		this.resultsCount = page.getByText(/^\d+ routines? (total|found)$/i);
		this.activeWorkoutNote = page.getByText(
			"A workout is in progress. Finish it or resume it before starting another day.",
		);
	}
	/**
	 * Navigate to the routines page
	 */
	async goto(): Promise<void> {
		await this.navigateTo("/routines");
		await this.waitForRoutinesReady();
	}
	/**
	 * Wait for routines page to be fully loaded
	 */
	async waitForRoutinesReady(): Promise<void> {
		await this.waitForLoadingComplete();
		await expect(this.pageHeading).toBeVisible({ timeout: 15_000 });
	}
	/**
	 * Check if the routines page is displayed
	 */
	async isRoutinesPageVisible(): Promise<boolean> {
		return this.isVisible(this.pageHeading);
	}
	/** One routine's library panel. */
	panel(name: string): Locator {
		return this.page.getByRole("article", { name, exact: true });
	}
	/** A named day's Start action in the library. */
	startButton(dayName: string): Locator {
		return this.page.getByRole("button", {
			name: `Start ${dayName}`,
			exact: true,
		});
	}
	/** The builder dialog for a routine. */
	builder(name: string): Locator {
		return this.page.getByRole("dialog", {
			name: `Build routine: ${name}`,
			exact: true,
		});
	}
	/** Opens the builder from the routine's panel (Build or Set up routine). */
	async openBuilder(name: string): Promise<Locator> {
		await this.panel(name)
			.getByRole("button", { name: /^(Build|Set up) routine: / })
			.click();
		const builder = this.builder(name);
		await expect(builder).toBeVisible();
		return builder;
	}
	/**
	 * Search for routines
	 */
	async search(query: string): Promise<void> {
		await this.searchInput.fill(query);
		// Wait for debounce
		await this.page.waitForTimeout(350);
		await this.waitForLoadingComplete();
	}
	/**
	 * Clear the search input
	 */
	async clearSearch(): Promise<void> {
		await this.searchInput.clear();
		// Wait for debounce
		await this.page.waitForTimeout(350);
		await this.waitForLoadingComplete();
	}
	/**
	 * Get the current search query
	 */
	async getSearchQuery(): Promise<string> {
		return (await this.searchInput.inputValue()) || "";
	}
	/**
	 * Click the create routine button
	 */
	async clickCreateRoutine(): Promise<void> {
		await this.createRoutineButton.click();
	}
	/**
	 * Check if create routine modal is open
	 */
	async isCreateRoutineModalOpen(): Promise<boolean> {
		return this.isVisible(
			this.page.getByRole("dialog").filter({ hasText: /routine/i }),
		);
	}
	/**
	 * Get the number of visible routine panels
	 */
	async getRoutineCardsCount(): Promise<number> {
		await this.waitForConvexData();
		return this.routinePanels.count();
	}
	/**
	 * Check if the empty state is displayed
	 */
	async hasEmptyState(): Promise<boolean> {
		return this.isVisible(this.emptyState);
	}
	/**
	 * Check if no results state is displayed
	 */
	async hasNoResults(): Promise<boolean> {
		return this.isVisible(this.noResultsState);
	}
	/**
	 * Get the results count text
	 */
	async getResultsCountText(): Promise<string | undefined> {
		if (await this.isVisible(this.resultsCount, 2000)) {
			return this.resultsCount.textContent();
		}
		return null;
	}
	/**
	 * Open the builder of the routine at an index
	 */
	async clickRoutineByIndex(index: number): Promise<void> {
		await this.routinePanels
			.nth(index)
			.getByRole("button", { name: /^(Build|Set up) routine: / })
			.click();
	}
	/**
	 * Check if search input is visible
	 */
	async isSearchVisible(): Promise<boolean> {
		return this.isVisible(this.searchInput);
	}
	/**
	 * Fill routine form in the modal
	 */
	async fillRoutineForm(name: string, description?: string): Promise<void> {
		const nameInput = this.page.getByLabel(/name/i);
		await nameInput.fill(name);
		if (description) {
			const descInput = this.page.getByLabel(/description/i);
			await descInput.fill(description);
		}
	}
	/**
	 * Submit the create/edit routine form
	 */
	async submitRoutineForm(): Promise<void> {
		const submitButton = this.page.getByRole("button", {
			name: /create|save|submit/i,
		});
		await submitButton.click();
		await this.waitForLoadingComplete();
	}
	/**
	 * Close the routine modal
	 */
	async closeRoutineModal(): Promise<void> {
		await this.page
			.getByRole("dialog", { name: /^(Create|Edit) Routine$/ })
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
	}
	/**
	 * Get routine names visible on the page
	 */
	async getVisibleRoutineNames(): Promise<string[]> {
		return this.routinePanels
			.getByRole("heading", { level: 2 })
			.allTextContents();
	}
	/**
	 * Check if a routine with the given name exists
	 */
	async routineExists(name: string): Promise<boolean> {
		return this.isVisible(this.panel(name));
	}
}
export default RoutinesPage;
