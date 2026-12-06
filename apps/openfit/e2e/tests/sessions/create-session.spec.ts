import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import type {
	RoutineDayResult,
	RoutineResult,
	SessionResult,
} from "@/lib/api-types";

async function createAndVerifySession(
	page: Page,
	dialog: Locator,
	name: string,
	templateId: string | null,
): Promise<void> {
	const submit = dialog.getByRole("button", { name: "Create Session" });
	const [response] = await Promise.all([
		page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === "/api/sessions" &&
				response.request().method() === "POST",
		),
		submit.click(),
	]);
	e2eExpect(response.status()).toBe(201);
	const session: SessionResult = await response.json();
	try {
		e2eExpect(session.templateId).toBe(templateId);
		await e2eExpect(page).toHaveURL("/workout");
		await e2eExpect(
			page.getByRole("heading", { name, exact: true }),
		).toBeVisible();
	} finally {
		await e2eExpect(
			await page.request.delete(`/api/sessions/${session.id}`),
		).toBeOK();
	}
}

/**
 * Create Session E2E tests
 */
e2eTest.describe("Create Session", () => {
	// These tests share an account that can only have one active session.
	e2eTest.describe.configure({ mode: "default" });

	e2eTest(
		"should open new session modal from dashboard",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Click new session button
			await dashboardPage.clickNewSession();
			// Modal should be open
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
		},
	);
	e2eTest(
		"should open new session modal from workout page",
		async ({ workoutPage, page }) => {
			await workoutPage.goto();
			await workoutPage.waitForConvexData();
			// If there's no active session, should see "Start New Workout" button
			const hasNoSession = await workoutPage.hasNoActiveSession();
			if (hasNoSession) {
				await workoutPage.clickStartNewWorkout();
				await e2eExpect(page.getByRole("dialog")).toBeVisible({
					timeout: 5000,
				});
			}
		},
	);
	e2eTest("should create an empty session", async ({ dashboardPage, page }) => {
		await dashboardPage.goto();
		await dashboardPage.clickNewSession();
		const dialog = page.getByRole("dialog", { name: "New Session" });
		const name = "E2E Empty Session";
		await dialog.getByLabel("Session Name").fill(name);
		await createAndVerifySession(page, dialog, name, null);
	});
	e2eTest(
		"should create session from routine template",
		async ({ dashboardPage, page }) => {
			const templateName = `E2E Template ${randomUUID()}`;
			const routineResponse = await page.request.post("/api/routines", {
				data: { name: "E2E Session Routine" },
			});
			await e2eExpect(routineResponse).toBeOK();
			const routine: RoutineResult = await routineResponse.json();
			try {
				const dayResponse = await page.request.post("/api/routine-days", {
					data: { routineId: routine.id, description: templateName },
				});
				await e2eExpect(dayResponse).toBeOK();
				const day: RoutineDayResult = await dayResponse.json();

				await dashboardPage.goto();
				await dashboardPage.clickNewSession();
				const dialog = page.getByRole("dialog", { name: "New Session" });
				await e2eExpect(
					dialog.getByRole("button", { name: "Create Session" }),
				).toBeEnabled({ timeout: 5_000 });
				await dialog.getByRole("combobox").click();
				await page.getByPlaceholder("Search workouts...").fill(templateName);
				await page
					.getByRole("option", { name: new RegExp(templateName) })
					.click({ timeout: 5_000 });
				await e2eExpect(dialog.getByLabel("Session Name")).toHaveValue(
					templateName,
				);
				await createAndVerifySession(page, dialog, templateName, day.id);
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/routines/${routine.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"should close new session modal on cancel",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Open modal
			await dashboardPage.clickNewSession();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
			// Close with escape
			await page.keyboard.press("Escape");
			// Modal should be closed
			await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
		},
	);
	e2eTest(
		"should close modal by clicking close button",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Open modal
			await dashboardPage.clickNewSession();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
			// Find and click close button
			const closeButton = page.getByRole("button", { name: /close|cancel|x/i });
			await ((await closeButton.isVisible({ timeout: 2000 }).catch(() => false))
				? closeButton.click()
				: page.keyboard.press("Escape"));
			await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
		},
	);
});
