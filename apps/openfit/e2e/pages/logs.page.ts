import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";

/** Long weekday and date, as Logs names a day ("Tuesday, May 19"). */
function dayName(date: Date): string {
	return date.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	});
}

/**
 * Page object for Workout Logs: the month calendar, the selected-day panel, List, and the
 * shared workout detail. Locators use accessible names; the tests run in UTC.
 */
export class LogsPage extends BasePage {
	readonly pageHeading: Locator;
	readonly pageSubtext: Locator;
	readonly previousMonthButton: Locator;
	readonly nextMonthButton: Locator;
	readonly todayButton: Locator;
	readonly calendarButton: Locator;
	readonly listButton: Locator;
	readonly searchInput: Locator;
	readonly ratingFilter: Locator;
	readonly newSessionButton: Locator;
	constructor(page: Page) {
		super(page);
		this.pageHeading = page.getByRole("heading", {
			name: "Workout Logs",
			exact: true,
		});
		this.pageSubtext = page.getByText(
			/track your progress and review past sessions/i,
		);
		this.previousMonthButton = page.getByRole("button", {
			name: "Previous month",
		});
		this.nextMonthButton = page.getByRole("button", { name: "Next month" });
		this.todayButton = page.getByRole("button", { name: "Today", exact: true });
		this.calendarButton = page.getByRole("button", {
			name: "Calendar",
			exact: true,
		});
		this.listButton = page.getByRole("button", { name: "List", exact: true });
		this.searchInput = page.getByRole("searchbox", { name: "Search sessions" });
		this.ratingFilter = page.getByRole("combobox", {
			name: "Filter by rating",
		});
		this.newSessionButton = page.getByRole("button", {
			name: "New Session",
			exact: true,
		});
	}

	async goto(): Promise<void> {
		await this.navigateTo("/logs");
		await expect(this.pageHeading).toBeVisible({ timeout: 15_000 });
	}

	/** The month heading ("May 2026"). */
	monthHeading(label: string): Locator {
		return this.page.getByRole("heading", { name: label, exact: true });
	}

	/** A day in the month grid, named by date and matching workout count. */
	day(date: Date, count?: number): Locator {
		const label = dayName(date);
		return this.page.getByRole("button", {
			name:
				count === undefined
					? new RegExp(`^${label}, \\d+ workouts?$`)
					: `${label}, ${count} ${count === 1 ? "workout" : "workouts"}`,
		});
	}

	/** Every day target in the visible month grid. */
	allDays(): Locator {
		return this.page.getByRole("button", {
			name: /^[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}, \d+ workouts?$/,
		});
	}

	/** The selected-day panel. */
	dayPanel(date: Date): Locator {
		return this.page.getByRole("region", { name: dayName(date), exact: true });
	}

	/** A workout summary in the selected-day panel. */
	workoutRow(date: Date, name: string): Locator {
		return this.dayPanel(date).getByRole("button", { name: new RegExp(name) });
	}

	/** A workout card in List. */
	listCard(name: string): Locator {
		return this.page
			.getByRole("listitem")
			.filter({ hasText: name })
			.getByRole("button");
	}

	/** The shared workout detail, named by the workout or the current task. */
	dialog(name: string): Locator {
		return this.page.getByRole("dialog", { name, exact: true });
	}

	async filterByRating(label: string): Promise<void> {
		await this.ratingFilter.click();
		await this.page.getByRole("option", { name: label, exact: true }).click();
	}
}
export default LogsPage;
