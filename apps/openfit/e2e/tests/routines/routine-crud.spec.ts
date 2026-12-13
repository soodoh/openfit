import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";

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
			await routinesPage.goto();
			await routinesPage.waitForConvexData();
			const hasEmpty = await routinesPage.hasEmptyState();
			if (hasEmpty) {
				e2eTest.skip();
				return;
			}
			await routinesPage.clickRoutineByIndex(0);
			await e2eExpect(
				page.getByRole("dialog", { name: /^Build routine: / }),
			).toBeVisible({ timeout: 5000 });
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
