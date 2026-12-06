import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { textContrast } from "@/e2e/utils/contrast";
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
		"keeps failed Finish recovery visible in the workout review",
		async ({ page }) => {
			const name = `Finish recovery ${randomUUID()}`;
			const creation = await page.request.post("/api/sessions", {
				data: { name },
			});
			await e2eExpect(creation).toBeOK();
			const session: SessionResult = await creation.json();
			const sessionPath = `/api/sessions/${session.id}`;
			let shouldFail = true;
			try {
				await page.route(`**${sessionPath}`, async (route) => {
					if (shouldFail && route.request().method() === "PATCH") {
						await route.fulfill({ status: 503, json: { error: "Try later" } });
					} else {
						await route.continue();
					}
				});
				await page.setViewportSize({ width: 320, height: 640 });
				await page.emulateMedia({ reducedMotion: "reduce" });
				await page.goto("/workout");
				await e2eExpect(
					page.getByRole("heading", { name, exact: true }),
				).toBeVisible();
				await page
					.getByRole("button", { name: "End Session", exact: true })
					.click();
				const review = page.getByRole("dialog", {
					name: "Finish Workout",
					exact: true,
				});
				const notes = review.getByRole("textbox", { name: "Notes" });
				await notes.fill("Keep these workout notes");
				const finish = review.getByRole("button", {
					name: "Finish Workout",
					exact: true,
				});
				await finish.press("Enter");
				const failure = review
					.getByRole("status")
					.filter({ hasText: "Failed to finish workout." });
				await e2eExpect(failure).toBeInViewport();
				await e2eExpect(finish).toBeFocused();
				await e2eExpect(notes).toHaveValue("Keep these workout notes");
				shouldFail = false;
				await finish.press("Enter");
				await e2eExpect(page).toHaveURL("/logs");
				await e2eExpect(
					page.getByRole("link", { name: "Resume workout" }),
				).toHaveCount(0);
			} finally {
				await e2eExpect(await page.request.delete(sessionPath)).toBeOK();
			}
		},
	);
	e2eTest(
		"resumes logged progress and keeps workout controls reachable with a notification",
		async ({ page }) => {
			const exerciseResponse = await page.request.get("/api/exercises?limit=1");
			await e2eExpect(exerciseResponse).toBeOK();
			const { page: exercises } = await exerciseResponse.json();
			e2eExpect(exercises).toHaveLength(1);
			const name = `Tempo Workout ${randomUUID()}`;
			const sessionResponse = await page.request.post("/api/sessions", {
				data: { name },
			});
			await e2eExpect(sessionResponse).toBeOK();
			const session: SessionResult = await sessionResponse.json();

			try {
				await e2eExpect(
					await page.request.post("/api/set-groups", {
						data: {
							sessionId: session.id,
							exerciseId: exercises[0].id,
							numSets: 1,
						},
					}),
				).toBeOK();
				await page.emulateMedia({ colorScheme: "light" });
				await page.setViewportSize({ width: 320, height: 700 });
				await page.goto("/workout");
				const rpe = page.getByRole("button", { name: "Set RPE", exact: true });
				await e2eExpect(rpe).toBeVisible();
				e2eExpect(await textContrast(rpe)).toBeGreaterThanOrEqual(4.5);
				const completed = page.getByRole("checkbox", {
					name: "Mark as Completed",
				});
				await completed.click();
				await e2eExpect(completed).toBeChecked();
				const nav = page.getByRole("navigation", { name: "Primary" });
				await e2eExpect(nav).toBeVisible();
				await nav.getByRole("link", { name: "Exercises" }).click();
				await e2eExpect(page).toHaveURL("/exercises");
				await page.reload();
				const target = page.getByRole("link", { name: "Resume workout" });
				await e2eExpect(target).toBeInViewport();
				const box = await target.boundingBox();
				if (!box) throw new Error("Resume workout link has no layout box");
				e2eExpect(box.height).toBeGreaterThanOrEqual(44);
				e2eExpect(box.width).toBeGreaterThanOrEqual(44);
				e2eExpect(box.x).toBeGreaterThanOrEqual(0);
				e2eExpect(box.x + box.width).toBeLessThanOrEqual(320);
				await target.click();
				await e2eExpect(
					page.getByRole("heading", { name, exact: true }),
				).toBeVisible();
				await e2eExpect(target).toHaveCount(0);
				await e2eExpect(
					page.getByText("1 / 1 sets", { exact: true }),
				).toHaveCSS("font-variant-numeric", "lining-nums tabular-nums");
				await page.getByRole("button", { name: /1 set Done$/ }).click();
				await e2eExpect(completed).toBeChecked();
				const current = await page.request.get("/api/sessions/current");
				await e2eExpect(current).toBeOK();
				e2eExpect(await current.json()).toMatchObject({ id: session.id });
				const finish = page
					.getByRole("region", { name: "Active workout bar" })
					.getByRole("button", { name: "Finish", exact: true });
				await e2eExpect(finish).toBeInViewport();
				await finish.click({ trial: true });
				await nav
					.getByRole("link", { name: "Dashboard" })
					.click({ trial: true });
				await page
					.getByRole("button", { name: "Delete set", exact: true })
					.click();
				const notification = page
					.getByRole("region", { name: "Notifications" })
					.getByText("Set deleted");
				await e2eExpect(notification).toBeVisible();
				await page.evaluate(() =>
					window.scrollTo(0, document.documentElement.scrollHeight),
				);
				const endSession = page.getByRole("button", { name: "End Session" });
				await e2eExpect(endSession).toBeInViewport();
				// Don't let actionability retries pass by waiting for the notice to expire.
				const endSessionHasHitTarget = await endSession.evaluate((button) => {
					const rect = button.getBoundingClientRect();
					return button.contains(
						document.elementFromPoint(
							rect.x + rect.width / 2,
							rect.y + rect.height / 2,
						),
					);
				});
				e2eExpect(endSessionHasHitTarget).toBe(true);
				await endSession.click();
				await e2eExpect(
					page.getByRole("dialog", { name: "Finish Workout", exact: true }),
				).toBeVisible();
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);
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
