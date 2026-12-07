import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";

/**
 * Page object for the signed-in Dashboard at `/`.
 */
export class DashboardPage extends BasePage {
	readonly heading: Locator;
	readonly launchArea: Locator;
	readonly inProgress: Locator;
	readonly newWorkoutButton: Locator;
	readonly browseRoutinesLink: Locator;
	readonly recentWorkouts: Locator;
	readonly viewLogsLink: Locator;
	readonly firstWorkoutState: Locator;
	readonly trainingSummary: Locator;
	readonly progress: Locator;
	/** The visible Resume: the desktop bar or the phone row above the tabs. */
	readonly resumeWorkoutLink: Locator;

	constructor(page: Page) {
		super(page);
		const main = page.getByRole("main");
		this.heading = main.getByRole("heading", {
			level: 1,
			name: "Dashboard",
			exact: true,
		});
		this.launchArea = main.getByRole("region", { name: "Today's workouts" });
		this.inProgress = this.launchArea.getByRole("region", {
			name: "In progress",
		});
		this.newWorkoutButton = this.launchArea.getByRole("button", {
			name: "New workout",
			exact: true,
		});
		this.browseRoutinesLink = this.launchArea.getByRole("link", {
			name: "Browse routines",
		});
		this.recentWorkouts = main.getByRole("region", {
			name: "Recent workouts",
		});
		this.viewLogsLink = this.recentWorkouts.getByRole("link", {
			name: "View logs",
		});
		this.firstWorkoutState = this.recentWorkouts.getByText("No workouts yet");
		this.trainingSummary = main.getByRole("region", {
			name: "Training summary",
		});
		this.progress = main.getByRole("region", { name: "Progress & analytics" });
		this.resumeWorkoutLink = page
			.getByRole("link", { name: "Resume workout" })
			.filter({ visible: true })
			.first();
	}

	async goto(): Promise<void> {
		await this.navigateTo("/");
		await this.waitForDashboardReady();
	}

	async waitForDashboardReady(): Promise<void> {
		await this.waitForLoadingComplete();
		await expect(this.heading).toBeVisible({ timeout: 15_000 });
	}

	/** A scheduled workout's Start, named for the workout. */
	startButton(workout: string): Locator {
		return this.launchArea.getByRole("button", {
			name: `Start ${workout}`,
			exact: true,
		});
	}

	scheduledWorkout(workout: string): Locator {
		return this.launchArea.getByRole("listitem").filter({ hasText: workout });
	}

	async clickNewWorkout(): Promise<void> {
		await this.newWorkoutButton.click();
	}

	async hasActiveSession(): Promise<boolean> {
		return this.isVisible(this.inProgress);
	}

	async clickResumeSession(): Promise<void> {
		await this.clickAndNavigate(this.resumeWorkoutLink);
	}
}
export default DashboardPage;
