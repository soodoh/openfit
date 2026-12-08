import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { AdminPage } from "@/e2e/pages/admin.page";
import { expectHeaderStaysWhileRevealing } from "@/e2e/utils/journey.helper";
import type { RoutineResult } from "@/lib/api-types";

test("keeps the gym draft and equipment recovery in one named overlay", async ({
	page,
	isMobile,
	hasTouch,
}) => {
	if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	const account = page.getByRole("button", { name: "Account", exact: true });
	await account.click();
	await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
	const profile = page.getByRole("dialog", { name: "Profile", exact: true });
	await expect(profile).toBeVisible();
	await expect(profile).toHaveCSS("animation-name", "none");
	if (isMobile) {
		const box = await profile.boundingBox();
		expect(box?.height).toBeGreaterThan(
			(page.viewportSize()?.height ?? 0) * 0.9,
		);
	}
	const tab = profile.getByRole("tab", { name: "Equipment" });
	await tab.click();
	await profile.getByRole("button", { name: "Add gym", exact: true }).click();
	const form = page.getByRole("dialog", { name: "Add gym", exact: true });
	const save = form.getByRole("button", { name: "Add gym", exact: true });
	await save.click();
	const name = form.getByRole("textbox", { name: "Gym name" });
	await expect(name).toHaveAccessibleDescription("Gym name is required");
	await name.fill("Unsaved test gym");
	const search = form.getByRole("textbox", { name: "Find equipment" });
	await save.click();
	await expect(search).toHaveAccessibleDescription(
		"Select at least one piece of equipment",
	);
	await expect(
		form.getByRole("group", { name: "Equipment", exact: true }),
	).toHaveAccessibleDescription("Select at least one piece of equipment");
	await search.fill("no-such-equipment-81");
	await expect(
		form.getByRole("status").filter({ hasText: "No equipment matches" }),
	).toBeVisible();
	await search.fill("Barbell");
	await form.getByRole("button", { name: "Barbell", exact: true }).click();
	await expect(
		form.getByRole("button", { name: "Remove Barbell" }),
	).toBeVisible();
	await expect(search).not.toHaveAttribute("aria-invalid", "true");
	await expect(page.getByRole("dialog")).toHaveCount(1);
	await page.keyboard.press("Escape");
	if (hasTouch) await page.touchscreen.tap(2, 2);
	else await page.mouse.click(2, 2);
	await expect(name).toHaveValue("Unsaved test gym");
	await form.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(
		profile.getByRole("button", { name: "Add gym", exact: true }),
	).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(profile).toBeHidden();
	await expect(account).toBeFocused();
});

test("announces equipment loading and failure without moving focus and retries inline", async ({
	page,
}) => {
	let shouldFail = true;
	const initialRequest = Promise.withResolvers<void>();
	await page.route("**/api/lookups/equipment", async (route) => {
		await initialRequest.promise;
		if (shouldFail)
			await route.fulfill({ status: 503, json: { error: "Unavailable" } });
		else await route.continue();
	});
	await page.goto("/");
	await page.getByRole("button", { name: "Account", exact: true }).click();
	await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
	const profile = page.getByRole("dialog", { name: "Profile", exact: true });
	await profile.getByRole("tab", { name: "Equipment" }).click();
	await profile.getByRole("button", { name: "Add gym", exact: true }).click();
	const form = page.getByRole("dialog", { name: "Add gym", exact: true });
	const name = form.getByRole("textbox", { name: "Gym name" });
	await name.fill("Test draft");
	const status = form.getByRole("status");
	try {
		await expect(
			status.filter({ hasText: "Loading equipment…" }),
		).toBeVisible();
	} finally {
		initialRequest.resolve();
	}
	await expect(
		status.filter({ hasText: "Could not load equipment." }),
	).toBeVisible();
	await expect(name).toBeFocused();
	shouldFail = false;
	const retry = form.getByRole("button", {
		name: "Retry loading equipment",
	});
	await retry.press("Enter");
	const search = form.getByRole("textbox", { name: "Find equipment" });
	await expect(search).toBeFocused();
	await expect(name).toHaveValue("Test draft");
});

test("keeps Close clear of the routine builder fields and day list", async ({
	page,
	hasTouch,
}) => {
	const name = `Routine tabs ${randomUUID()}`;
	const response = await page.request.post("/api/routines", { data: { name } });
	await expect(response).toBeOK();
	const routine: RoutineResult = await response.json();
	try {
		for (const description of [
			"First training day",
			"Second training day",
			"Third training day",
		]) {
			await expect(
				await page.request.post("/api/routine-days", {
					data: { routineId: routine.id, description },
				}),
			).toBeOK();
		}
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto("/routines");
		await page
			.getByRole("button", { name: `Build routine: ${name}`, exact: true })
			.click();
		const dialog = page.getByRole("dialog", {
			name: `Build routine: ${name}`,
			exact: true,
		});
		const field = dialog.getByRole("textbox", { name: "Routine name" });
		const close = dialog.getByRole("button", { name: "Close", exact: true });
		const input = await field.boundingBox();
		const dismissal = await close.boundingBox();
		if (!input || !dismissal) throw new Error("Missing routine name or Close");
		expect(input.x + input.width).toBeLessThanOrEqual(dismissal.x);
		const thirdDay = dialog
			.getByRole("navigation", { name: "Workout days" })
			.getByRole("button", { name: /^3\. Third training day/ });
		if (hasTouch) await thirdDay.tap();
		else await thirdDay.click();
		await expect(dialog.getByRole("textbox", { name: "Day name" })).toHaveValue(
			"Third training day",
		);
		await expect(
			dialog.getByRole("button", { name: "All days", exact: true }),
		).toBeFocused();
	} finally {
		await expect(
			await page.request.delete(`/api/routines/${routine.id}`),
		).toBeOK();
	}
});

test.describe("phone sheets above a soft keyboard", { tag: "@webkit" }, () => {
	// An iPhone 12 keyboard leaves about 360 of the 664 px viewport.
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 360 });
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("keeps Replace exercise's title and Close put and Replace reachable", async ({
		page,
	}) => {
		const name = `Replace sheet ${randomUUID()}`;
		const response = await page.request.post("/api/routines", {
			data: { name },
		});
		await expect(response).toBeOK();
		const routine: RoutineResult = await response.json();
		try {
			const day = await page.request.post("/api/routine-days", {
				data: { routineId: routine.id, description: "Push day" },
			});
			await expect(day).toBeOK();
			const exercises = await page.request.get("/api/exercises?limit=1");
			await expect(exercises).toBeOK();
			const {
				page: [exercise],
			}: { page: { id: string }[] } = await exercises.json();
			await expect(
				await page.request.post("/api/set-groups", {
					data: {
						routineDayId: (await day.json()).id,
						exerciseId: exercise.id,
						numSets: 2,
					},
				}),
			).toBeOK();
			await page.goto("/routines");
			await page
				.getByRole("button", { name: `Build routine: ${name}`, exact: true })
				.click();
			const builder = page.getByRole("dialog", {
				name: `Build routine: ${name}`,
				exact: true,
			});
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /^1\. Push day/ })
				.click();
			await builder
				.getByRole("button", { name: "Replace with similar exercise" })
				.click();
			const sheet = page.getByRole("dialog", { name: "Replace Exercise" });
			await expectHeaderStaysWhileRevealing(
				sheet,
				"Replace Exercise",
				sheet.getByRole("textbox", { name: "Search exercises" }),
				sheet.getByRole("button", { name: "Replace", exact: true }),
			);
		} finally {
			await expect(
				await page.request.delete(`/api/routines/${routine.id}`),
			).toBeOK();
		}
	});

	test("keeps the Admin exercise editor's title and Close put and Save reachable", async ({
		page,
	}) => {
		const admin = new AdminPage(page);
		await admin.goto();
		await admin.openCollection("Exercises");
		await admin.search("Exercises").fill("Barbell Bench Press - Medium Grip");
		await admin
			.record("Exercises", "Barbell Bench Press - Medium Grip")
			.getByRole("button", {
				name: "Edit exercise Barbell Bench Press - Medium Grip",
			})
			.click();
		const sheet = page.getByRole("dialog", { name: "Edit Exercise" });
		await expect(sheet.getByLabel("Name *")).toHaveValue(
			"Barbell Bench Press - Medium Grip",
		);
		await expectHeaderStaysWhileRevealing(
			sheet,
			"Edit Exercise",
			sheet.getByLabel("Name *"),
			sheet.getByRole("button", { name: "Save Changes" }),
		);
	});
});

test.describe("wide touch layout", { tag: "@webkit" }, () => {
	test.use({ hasTouch: true });
	test("keeps compact menu and tab targets separate", async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 768 });
		await page.goto("/");
		const account = page.getByRole("button", { name: "Account", exact: true });
		await account.tap();
		const profileItem = page.getByRole("menuitem", {
			name: "Profile",
			exact: true,
		});
		const logoutItem = page.getByRole("menuitem", {
			name: "Sign out",
			exact: true,
		});
		for (const item of [profileItem, logoutItem]) {
			const box = await item.boundingBox();
			expect(box?.width).toBeGreaterThanOrEqual(44);
			expect(box?.height).toBeGreaterThanOrEqual(44);
			expect(
				await item.evaluate((node) => {
					const { left, top } = node.getBoundingClientRect();
					return node.contains(document.elementFromPoint(left + 2, top + 2));
				}),
			).toBe(true);
		}
		await profileItem.tap();
		const tabs = await page.getByRole("tab").all();
		expect(tabs).toHaveLength(3);
		// Profile's sections form a left rail here, so tabs stack instead of sharing a row.
		let bottom = 0;
		for (const tab of tabs) {
			const box = await tab.boundingBox();
			if (!box) throw new Error("Tab not visible");
			expect(box.width).toBeGreaterThanOrEqual(44);
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.y).toBeGreaterThanOrEqual(bottom);
			bottom = box.y + box.height;
		}
	});
});
