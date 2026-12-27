import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";

/**
 * Active Workout Session E2E tests
 */
e2eTest.describe("Active Workout", () => {
	e2eTest.beforeEach(async ({ page, baseURL, workoutPage }) => {
		// Each test signs in as its own lifter, who has no workout in progress
		// whatever other specs are doing with the shared account.
		await registerFreshUser(page, baseURL, "active-workout");
		await workoutPage.goto();
	});
	e2eTest("should display workout page", async ({ workoutPage }) => {
		await workoutPage.waitForConvexData();
		// Should show either no active session or active session content
		const hasNoSession = await workoutPage.hasNoActiveSession();
		const hasSession = await workoutPage.hasActiveSession();
		e2eExpect(hasNoSession || hasSession).toBe(true);
	});
	e2eTest(
		"should show no active session state when appropriate",
		async ({ workoutPage }) => {
			await workoutPage.waitForConvexData();
			// Should show the empty state
			await e2eExpect(workoutPage.pageHeading).toBeVisible();
			await e2eExpect(workoutPage.noActiveSessionMessage).toBeVisible();
			await e2eExpect(workoutPage.startNewWorkoutButton).toBeVisible();
			await e2eExpect(workoutPage.backToDashboardButton).toBeVisible();
		},
	);
	e2eTest(
		"should offer a retry, not a new workout, when the check for one fails",
		async ({ workoutPage, page }) => {
			const created = await page.request.post("/api/sessions", {
				data: { name: "Unfinished workout" },
			});
			await e2eExpect(created).toBeOK();
			const currentRequest = "**/api/sessions/current";
			await page.route(currentRequest, (route) =>
				route.fulfill({ status: 500 }),
			);
			// Not workoutPage.goto(), which waits for the page to load a workout or none
			await page.goto("/workout");
			const failed = page.getByText(
				"Could not check for a workout in progress.",
			);
			// The app retries a failed request three times before giving up
			await e2eExpect(failed).toBeVisible({ timeout: 15_000 });
			await e2eExpect(workoutPage.pageHeading).toBeHidden();
			await e2eExpect(workoutPage.startNewWorkoutButton).toBeHidden();

			await page.unroute(currentRequest);
			await page.getByRole("button", { name: "Retry loading workout" }).click();

			await e2eExpect(workoutPage.sessionTitle).toHaveText(
				"Unfinished workout",
			);
			await e2eExpect(workoutPage.sessionTitle).toBeFocused();
			await e2eExpect(failed).toBeHidden();
		},
	);
	e2eTest(
		"says a workout is already in progress when this view is out of date",
		async ({ workoutPage, page }) => {
			await workoutPage.waitForConvexData();
			await workoutPage.clickStartNewWorkout();
			const dialog = page.getByRole("dialog", { name: "New Session" });
			await dialog.getByLabel("Session Name").fill("Second workout");
			const submit = dialog.getByRole("button", { name: "Create Session" });
			await e2eExpect(submit).toBeEnabled();
			// Another device starts a workout before this view checks again
			const created = await page.request.post("/api/sessions", {
				data: { name: "First workout" },
			});
			await e2eExpect(created).toBeOK();

			await submit.click();

			await e2eExpect(
				dialog.getByText("A workout is already in progress"),
			).toBeVisible();
			const current = await page.request.get("/api/sessions/current");
			e2eExpect((await current.json()).name).toBe("First workout");
		},
	);
	e2eTest(
		"should show start new workout button when no active session",
		async ({ workoutPage }) => {
			await workoutPage.waitForConvexData();
			await e2eExpect(workoutPage.startNewWorkoutButton).toBeVisible();
		},
	);
	e2eTest(
		"should navigate back to dashboard from empty state",
		async ({ workoutPage, page }) => {
			await workoutPage.waitForConvexData();
			await workoutPage.clickBackToDashboard();
			await e2eExpect(page).toHaveURL("/");
		},
	);
	e2eTest(
		"should open new session modal from empty state",
		async ({ workoutPage, page }) => {
			await workoutPage.waitForConvexData();
			await workoutPage.clickStartNewWorkout();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({
				timeout: 5000,
			});
		},
	);
	e2eTest(
		"should be able to close modal without creating session",
		async ({ workoutPage, page }) => {
			await workoutPage.waitForConvexData();
			// Open modal
			await workoutPage.clickStartNewWorkout();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({
				timeout: 5000,
			});
			// Close without creating
			await page.keyboard.press("Escape");
			await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
			// Should still show no active session, on screen and on the server
			await e2eExpect(workoutPage.pageHeading).toBeVisible();
			const current = await page.request.get("/api/sessions/current");
			await e2eExpect(current).toBeOK();
			e2eExpect(await current.json()).toBeNull();
		},
	);
});
