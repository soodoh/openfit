import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { BasePage } from "./base.page";
/**
 * Page object for the active workout session page
 */
export class WorkoutPage extends BasePage {
	readonly pageHeading: Locator;
	readonly noActiveSessionMessage: Locator;
	readonly startNewWorkoutButton: Locator;
	readonly backToDashboardButton: Locator;
	// Active session elements
	readonly activeWorkout: Locator;
	readonly sessionTitle: Locator;
	readonly sessionTimer: Locator;
	readonly finishSessionButton: Locator;
	readonly addExerciseButton: Locator;
	readonly exerciseList: Locator;
	// New session modal elements
	readonly newSessionModal: Locator;
	constructor(page: Page) {
		super(page);
		// No active session state
		this.pageHeading = page.getByRole("heading", {
			name: /no active workout/i,
		});
		this.noActiveSessionMessage = page.getByText(
			/start a new workout session to begin tracking/i,
		);
		this.startNewWorkoutButton = page.getByRole("button", {
			name: /start new workout/i,
		});
		this.backToDashboardButton = page.getByRole("button", {
			name: /back to dashboard/i,
		});
		this.activeWorkout = page.getByRole("main", { name: "Active workout" });
		this.sessionTitle = this.activeWorkout.getByRole("heading", { level: 1 });
		this.sessionTimer = this.activeWorkout.getByRole("timer", {
			name: "Elapsed workout time",
		});
		this.finishSessionButton = this.activeWorkout
			.getByRole("region", { name: "Active workout bar" })
			.getByRole("button", { name: "Finish", exact: true });
		this.addExerciseButton = this.activeWorkout.getByRole("button", {
			name: "Add exercise",
			exact: true,
		});
		this.exerciseList = this.activeWorkout
			.getByRole("region", { name: "Workout exercises" })
			.getByRole("article");
		// New session modal
		this.newSessionModal = page
			.getByRole("dialog")
			.filter({ hasText: /session|workout/i });
	}
	/**
	 * Navigate to the workout page
	 */
	async goto(): Promise<void> {
		await this.navigateTo("/workout");
		await this.waitForWorkoutPageReady();
	}
	/**
	 * Wait for workout page to be fully loaded
	 */
	async waitForWorkoutPageReady(): Promise<void> {
		await this.waitForLoadingComplete();
		// Either no active session or active session should be visible
		await expect(this.activeWorkout.or(this.pageHeading)).toBeVisible({
			timeout: 15_000,
		});
	}
	/**
	 * Check if the no active session state is displayed
	 */
	async hasNoActiveSession(): Promise<boolean> {
		return this.isVisible(this.pageHeading);
	}
	/**
	 * Check if there's an active session
	 */
	async hasActiveSession(): Promise<boolean> {
		return this.isVisible(this.activeWorkout);
	}
	/**
	 * Click the start new workout button
	 */
	async clickStartNewWorkout(): Promise<void> {
		await this.startNewWorkoutButton.click();
	}
	/**
	 * Check if new session modal is open
	 */
	async isNewSessionModalOpen(): Promise<boolean> {
		return this.isVisible(this.newSessionModal);
	}
	/**
	 * Click back to dashboard button
	 */
	async clickBackToDashboard(): Promise<void> {
		await this.clickAndNavigate(this.backToDashboardButton);
	}
	/**
	 * Get the session title
	 */
	async getSessionTitle(): Promise<string | null> {
		if (await this.isVisible(this.sessionTitle)) {
			return this.sessionTitle.textContent();
		}
		return null;
	}
	/**
	 * Check if timer is visible
	 */
	async isTimerVisible(): Promise<boolean> {
		return this.isVisible(this.sessionTimer);
	}
	/**
	 * Click finish session button
	 */
	async clickFinishSession(): Promise<void> {
		await this.finishSessionButton.click();
	}
	/**
	 * Check if finish session confirmation is shown
	 */
	async isFinishConfirmationOpen(): Promise<boolean> {
		return this.isVisible(
			this.page.getByRole("dialog", { name: "Finish Workout" }),
		);
	}
	/**
	 * Confirm finishing the session
	 */
	async confirmFinishSession(): Promise<void> {
		const confirmButton = this.page
			.getByRole("dialog", { name: "Finish Workout" })
			.getByRole("button", { name: "Finish Workout", exact: true });
		await confirmButton.click();
		await this.waitForLoadingComplete();
	}
	/**
	 * Click add exercise button
	 */
	async clickAddExercise(): Promise<void> {
		await this.addExerciseButton.click();
	}
	/**
	 * Check if add exercise modal is open
	 */
	async isAddExerciseModalOpen(): Promise<boolean> {
		return this.isVisible(
			this.page.getByRole("dialog").filter({ hasText: /exercise/i }),
		);
	}
	/**
	 * Get the number of exercises in the current session
	 */
	async getExerciseCount(): Promise<number> {
		return this.exerciseList.count();
	}
	/**
	 * Close any open modal
	 */
	async closeModal(): Promise<void> {
		const closeButton = this.page.getByRole("button", {
			name: /close|cancel|x/i,
		});
		await ((await this.isVisible(closeButton))
			? closeButton.click()
			: this.page.keyboard.press("Escape"));
	}
	/**
	 * Fill new session form
	 */
	async fillNewSessionForm(options?: {
		name?: string;
		fromTemplate?: boolean;
		templateName?: string;
	}): Promise<void> {
		if (options?.name) {
			const nameInput = this.page.getByLabel(/name|title/i);
			if (await this.isVisible(nameInput)) {
				await nameInput.fill(options.name);
			}
		}
		if (options?.fromTemplate && options?.templateName) {
			const templateSelect = this.page.getByRole("combobox", {
				name: "Start from a Routine",
			});
			if (await this.isVisible(templateSelect)) {
				await templateSelect.click();
				await this.page
					.getByRole("option", { name: new RegExp(options.templateName, "i") })
					.click();
			}
		}
	}
	/**
	 * Submit the new session form
	 */
	async submitNewSessionForm(): Promise<void> {
		const submitButton = this.page.getByRole("button", {
			name: /create|start|begin/i,
		});
		await submitButton.click();
		await this.waitForLoadingComplete();
	}
	/**
	 * Rate the session (if rating UI is available)
	 */
	async rateSession(rating: number): Promise<void> {
		// Rating is typically done via star buttons or similar
		const ratingButton = this.page
			.locator(`[data-rating="${rating}"], button:has-text("${rating}")`)
			.first();
		if (await this.isVisible(ratingButton)) {
			await ratingButton.click();
		}
	}
}

export default WorkoutPage;
