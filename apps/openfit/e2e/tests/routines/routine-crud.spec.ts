import { randomUUID } from "node:crypto";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import type { RoutineResult } from "@/lib/api-types";

/**
 * Routine CRUD operations E2E tests
 *
 * Note: These tests modify data. In a real test environment,
 * you may want to use database seeding/cleanup for isolation.
 */
e2eTest.describe("Routine CRUD", () => {
	e2eTest.describe.configure({ mode: "serial" });
	const testRoutineName = `E2E Test Routine ${Date.now()}`;
	const updatedRoutineName = `${testRoutineName} Updated`;
	e2eTest("should create a new routine", async ({ routinesPage, page }) => {
		await routinesPage.goto();
		await routinesPage.waitForConvexData();
		await routinesPage.clickCreateRoutine();
		// Wait for modal
		await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
		// Fill form
		const nameInput = page.getByLabel(/name/i);
		await nameInput.fill(testRoutineName);
		// Submit
		const submitButton = page.getByRole("button", {
			name: /create|save|submit/i,
		});
		await submitButton.click();
		// Wait for modal to close and data to update
		await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 10_000 });
		await routinesPage.waitForConvexData();
		// Verify routine was created
		const exists = await routinesPage.routineExists(testRoutineName);
		e2eExpect(exists).toBe(true);
	});
	e2eTest(
		"should rename an existing routine inline",
		async ({ routinesPage, page }) => {
			await routinesPage.goto();
			await routinesPage.waitForConvexData();
			// Depends on the routine created by the previous serial test.
			e2eTest.skip(
				!(await routinesPage.routineExists(testRoutineName)),
				"The created routine is unavailable",
			);
			const builder = await routinesPage.openBuilder(testRoutineName);
			const nameInput = builder.getByRole("textbox", { name: "Routine name" });
			await nameInput.fill(updatedRoutineName);
			const saved = page.waitForResponse(
				(response) =>
					new URL(response.url()).pathname.startsWith("/api/routines/") &&
					response.request().method() === "PATCH",
			);
			await nameInput.press("Enter");
			e2eExpect((await saved).ok()).toBe(true);
			// The dialog's accessible name follows the saved routine name, so the
			// pre-rename `builder` locator stops matching once the rename lands.
			const renamed = routinesPage.builder(updatedRoutineName);
			await renamed.getByRole("button", { name: "Close", exact: true }).click();
			await e2eExpect(renamed).toBeHidden();
			await e2eExpect(routinesPage.panel(updatedRoutineName)).toBeVisible();
		},
	);
	e2eTest(
		"should open the builder from a routine panel",
		async ({ routinesPage, page }) => {
			const name = `E2E Builder Routine ${randomUUID()}`;
			const created = await page.request.post("/api/routines", {
				data: { name },
			});
			await e2eExpect(created).toBeOK();
			const routine: RoutineResult = await created.json();
			try {
				await routinesPage.goto();
				await routinesPage.openBuilder(name);
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/routines/${routine.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"should validate required fields when creating routine",
		async ({ routinesPage, page }) => {
			await routinesPage.goto();
			await routinesPage.waitForConvexData();
			await routinesPage.clickCreateRoutine();
			await e2eExpect(page.getByRole("dialog")).toBeVisible();
			// Try to submit without filling required fields
			const submitButton = page.getByRole("button", {
				name: /create|save|submit/i,
			});
			await submitButton.click();
			// Should still be on the modal (validation failed)
			await e2eExpect(page.getByRole("dialog")).toBeVisible();
			// The required name field uses native form validation.
			const nameInput = page.getByLabel(/name/i);
			const isInvalid = await nameInput.evaluate(
				(element) => !(element as HTMLInputElement).checkValidity(),
			);
			const hasErrorText = await page
				.locator(".text-destructive, [class*='error']")
				.isVisible({ timeout: 1000 })
				.catch(() => false);
			e2eExpect(isInvalid || hasErrorText).toBe(true);
		},
	);
	e2eTest("should cancel routine creation", async ({ routinesPage, page }) => {
		await routinesPage.goto();
		await routinesPage.waitForConvexData();
		const cancelledRoutineName = `Should Not Be Created ${Date.now()}`;
		await routinesPage.clickCreateRoutine();
		await e2eExpect(page.getByRole("dialog")).toBeVisible();
		// Fill some data
		const nameInput = page.getByLabel(/name/i);
		await nameInput.fill(cancelledRoutineName);
		// Cancel
		await routinesPage.closeRoutineModal();
		// Modal should be closed
		await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
		await routinesPage.waitForConvexData();
		const exists = await routinesPage.routineExists(cancelledRoutineName);
		e2eExpect(exists).toBe(false);
	});
});

e2eTest(
	"should save a routine once when the create response is lost",
	async ({ routinesPage, page }) => {
		const name = `E2E Lost Response ${Date.now()}`;
		await routinesPage.goto();
		await routinesPage.waitForConvexData();

		// The server saves the routine, but the browser never hears back.
		let createRequests = 0;
		let createdId: string | undefined;
		await page.route("**/api/routines", async (route) => {
			if (route.request().method() !== "POST") {
				await route.fallback();
				return;
			}
			createRequests += 1;
			const response = await route.fetch();
			createdId = ((await response.json()) as { id: string }).id;
			await route.abort();
		});

		await routinesPage.clickCreateRoutine();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel(/name/i).fill(name);
		await dialog.getByRole("button", { name: "Create Routine" }).click();

		// A retry would follow the first failure before the form reports it.
		await e2eExpect(dialog.getByText("Failed to save routine")).toBeVisible({
			timeout: 10_000,
		});
		e2eExpect(createRequests).toBe(1);

		await routinesPage.goto();
		await routinesPage.waitForConvexData();
		await e2eExpect(routinesPage.panel(name)).toHaveCount(1);
		await page.request.delete(`/api/routines/${createdId}`);
	},
);
