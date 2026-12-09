import { createHash } from "node:crypto";
import { test as base } from "@playwright/test";
import { AdminPage } from "@/e2e/pages/admin.page";
import { DashboardPage } from "@/e2e/pages/dashboard.page";
import { ExercisesPage } from "@/e2e/pages/exercises.page";
import { LoginPage } from "@/e2e/pages/login.page";
import { LogsPage } from "@/e2e/pages/logs.page";
import { RoutinesPage } from "@/e2e/pages/routines.page";
import { WorkoutPage } from "@/e2e/pages/workout.page";
/**
 * Type definitions for page fixtures
 */
export type PageFixtures = {
	adminPage: AdminPage;
	loginPage: LoginPage;
	dashboardPage: DashboardPage;
	routinesPage: RoutinesPage;
	exercisesPage: ExercisesPage;
	workoutPage: WorkoutPage;
	logsPage: LogsPage;
};
/**
 * Extended test fixture with all page objects pre-instantiated
 *
 * Usage:
 * ```typescript
 * import { test, expect } from "@/e2e/fixtures/base.fixture";
 *
 * test("example test", async ({ dashboardPage }) => {
 *   await dashboardPage.goto();
 *   await expect(dashboardPage.heading).toBeVisible();
 * });
 * ```
 */
export const test = base.extend<PageFixtures>({
	// Model separate clients so rapid auth tests don't share a rate-limit bucket.
	// scripts/e2e-pr.sh tells OpenFit to read this header via OPENFIT_CLIENT_IP_HEADER.
	extraHTTPHeaders: async ({ extraHTTPHeaders }, applyFixture, testInfo) => {
		const clientId = createHash("sha256").update(testInfo.testId).digest();
		await applyFixture({
			...extraHTTPHeaders,
			"x-e2e-client-ip": `198.18.${clientId[0]}.${clientId[1]}`,
		});
	},
	adminPage: async ({ page }, applyFixture) => {
		await applyFixture(new AdminPage(page));
	},
	loginPage: async ({ page }, applyFixture) => {
		const loginPage = new LoginPage(page);
		await applyFixture(loginPage);
	},
	dashboardPage: async ({ page }, applyFixture) => {
		const dashboardPage = new DashboardPage(page);
		await applyFixture(dashboardPage);
	},
	routinesPage: async ({ page }, applyFixture) => {
		const routinesPage = new RoutinesPage(page);
		await applyFixture(routinesPage);
	},
	exercisesPage: async ({ page }, applyFixture) => {
		const exercisesPage = new ExercisesPage(page);
		await applyFixture(exercisesPage);
	},
	workoutPage: async ({ page }, applyFixture) => {
		const workoutPage = new WorkoutPage(page);
		await applyFixture(workoutPage);
	},
	logsPage: async ({ page }, applyFixture) => {
		const logsPage = new LogsPage(page);
		await applyFixture(logsPage);
	},
});
// Re-export expect for convenience
export { expect } from "@playwright/test";
