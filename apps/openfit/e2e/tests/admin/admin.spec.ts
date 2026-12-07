import { randomUUID } from "node:crypto";
import type { APIRequestContext, Locator } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";

async function expectTouchTarget(control: Locator, width: number) {
	const box = await control.boundingBox();
	if (!box) throw new Error("Control is not visible");
	expect(box.width).toBeGreaterThanOrEqual(44);
	expect(box.height).toBeGreaterThanOrEqual(44);
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(width);
	return box;
}

/** Remove any equipment a failed run left behind. */
async function removeEquipment(request: APIRequestContext, prefix: string) {
	const response = await request.get(
		`/api/admin/lookups?type=equipment&pageSize=100&search=${encodeURIComponent(prefix)}`,
	);
	if (!response.ok()) return;
	const { items } = (await response.json()) as {
		items: Array<{ id: string }>;
	};
	for (const { id } of items) {
		await request.delete(`/api/admin/lookups/${id}?type=equipment`);
	}
}

test("a regular user can't open Admin or its API", async ({
	page,
	baseURL,
}) => {
	await page.context().clearCookies();
	const registration = await page.request.post("/api/auth/sign-up/email", {
		headers: { origin: baseURL ?? "" },
		data: {
			name: "Admin Gate",
			email: `admin-gate-${randomUUID()}@example.com`,
			password: "admin-gate-test-only-password",
		},
	});
	await expect(registration).toBeOK();
	await page.goto("/admin");
	await expect(page).toHaveURL("/");
	await expect(
		page.getByRole("heading", { name: "Admin", exact: true }),
	).toHaveCount(0);
	expect((await page.request.get("/api/admin/users")).status()).toBe(403);
	const check = await page.request.get("/api/admin/check");
	await expect(check).toBeOK();
	expect(await check.json()).toEqual({ isAdmin: false });
});

test("an administrator searches and pages the exercise ledger", async ({
	adminPage,
	page,
	isMobile,
}) => {
	test.skip(isMobile, "The desktop ledger is a precise-pointer layout.");
	await adminPage.goto();
	const exercises = adminPage.collection("Exercises");
	const table = exercises.getByRole("table", { name: "Exercises" });
	for (const header of [
		"Name",
		"Level",
		"Category",
		"Equipment",
		"Primary muscles",
		"Actions",
	]) {
		await expect(
			table.getByRole("columnheader", { name: header }),
		).toBeVisible();
	}
	const pages = adminPage.pages("Exercises");
	const range = pages.getByText(/^Showing /);
	await expect(range).toHaveText(/^Showing 1–10 of \d+$/);
	await pages.getByRole("button", { name: "Next page" }).click();
	await expect(range).toHaveText(/^Showing 11–20 of \d+$/);
	await pages.getByRole("combobox", { name: "Page" }).click();
	await page.getByRole("option", { name: /^4 of \d+$/ }).click();
	await expect(range).toHaveText(/^Showing 31–40 of \d+$/);

	await exercises.getByRole("combobox", { name: "Rows per page" }).click();
	await page.getByRole("option", { name: "20", exact: true }).click();
	await expect(range).toHaveText(/^Showing 1–20 of \d+$/);
	await pages.getByRole("button", { name: "Next page" }).click();
	await expect(range).toHaveText(/^Showing 21–40 of \d+$/);

	await adminPage.search("Exercises").fill("Barbell Bench Press");
	await expect(range).toHaveText(/^Showing 1–\d+ of \d+$/);
	const bench = adminPage.record(
		"Exercises",
		"Barbell Bench Press - Medium Grip",
	);
	await expect(bench).toBeVisible();
	await expect(
		bench.getByRole("button", {
			name: "Edit exercise Barbell Bench Press - Medium Grip",
		}),
	).toHaveText("Edit");

	// The exercise editor keeps its fields and returns focus to the row's Edit.
	const edit = bench.getByRole("button", {
		name: "Edit exercise Barbell Bench Press - Medium Grip",
	});
	await edit.click();
	const form = page.getByRole("dialog", { name: "Edit Exercise" });
	await expect(form.getByLabel("Name *")).toHaveValue(
		"Barbell Bench Press - Medium Grip",
	);
	await page.keyboard.press("Escape");
	await expect(form).toBeHidden();
	await expect(edit).toBeFocused();

	await adminPage.search("Exercises").fill(`no-match-${randomUUID()}`);
	await expect(exercises.getByText(/^No exercises match/)).toBeVisible();
	await exercises.getByRole("button", { name: "Clear search" }).click();
	await expect(adminPage.search("Exercises")).toBeFocused();
	await expect(range).toHaveText(/^Showing 1–20 of \d+$/);
});

test("an administrator adds, edits and safely deletes equipment", async ({
	adminPage,
	page,
}) => {
	const prefix = `E2E Admin ${randomUUID().slice(0, 8)}`;
	const name = `${prefix} Rack`;
	const renamed = `${prefix} Squat Rack`;
	try {
		await adminPage.goto();
		await adminPage.openCollection("Equipment");
		const equipment = adminPage.collection("Equipment");
		const add = equipment.getByRole("button", { name: "Add equipment" });
		await add.click();
		const addDialog = page.getByRole("dialog", { name: "Add equipment" });
		await addDialog.getByRole("textbox", { name: "Name" }).fill(name);
		await addDialog.getByRole("button", { name: "Add equipment" }).click();
		await expect(addDialog).toBeHidden();
		await expect(add).toBeFocused();

		await adminPage.search("Equipment").fill(prefix);
		const row = adminPage.record("Equipment", name);
		await expect(row).toBeVisible();
		const edit = row.getByRole("button", { name: `Edit equipment ${name}` });
		await edit.click();
		const editDialog = page.getByRole("dialog", { name: "Edit equipment" });
		const field = editDialog.getByRole("textbox", { name: "Name" });
		await field.fill("   ");
		await editDialog.getByRole("button", { name: "Save changes" }).click();
		await expect(field).toHaveAttribute("aria-invalid", "true");
		await expect(field).toHaveAccessibleDescription(
			"Equipment name is required",
		);
		await expect(field).toBeFocused();
		await field.fill(renamed);
		// A changed draft survives Escape until it is saved or cancelled.
		await page.keyboard.press("Escape");
		await expect(field).toHaveValue(renamed);
		await editDialog.getByRole("button", { name: "Save changes" }).click();
		await expect(editDialog).toBeHidden();
		const renamedRow = adminPage.record("Equipment", renamed);
		await expect(renamedRow).toBeVisible();
		await expect(
			renamedRow.getByRole("button", { name: `Edit equipment ${renamed}` }),
		).toBeFocused();

		const more = renamedRow.getByRole("button", {
			name: `More actions for ${renamed}`,
		});
		await more.click();
		await page.getByRole("menuitem", { name: "Delete" }).click();
		const confirm = page.getByRole("dialog", { name: "Delete equipment?" });
		await expect(confirm).toHaveAccessibleDescription(
			`“${renamed}” will be permanently removed. This action cannot be undone.`,
		);
		await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(confirm).toBeHidden();
		await expect(more).toBeFocused();
		await expect(renamedRow).toBeVisible();

		await more.click();
		await page.getByRole("menuitem", { name: "Delete" }).click();
		await confirm.getByRole("button", { name: "Delete equipment" }).click();
		await expect(confirm).toBeHidden();
		await expect(
			equipment.getByRole("heading", { name: "Equipment", exact: true }),
		).toBeFocused();
		await expect(equipment.getByText(/^No equipment match/)).toBeVisible();
	} finally {
		await removeEquipment(page.request, prefix);
	}
});

test("Admin rows stay reachable by touch at 320px", async ({
	adminPage,
	page,
	hasTouch,
}) => {
	test.skip(!hasTouch, "Touch rows are checked with touch input.");
	await page.setViewportSize({ width: 320, height: 640 });
	await adminPage.goto();
	await expect(adminPage.collectionPicker).toHaveText(/Exercises/);
	const list = adminPage
		.collection("Exercises")
		.getByRole("list", { name: "Exercises" });
	const first = list.getByRole("listitem").first();
	await expect(first).toBeVisible();
	const edit = first.getByRole("button", { name: /^Edit exercise / });
	const more = first.getByRole("button", { name: /^More actions for / });
	const editBox = await expectTouchTarget(edit, 320);
	const moreBox = await expectTouchTarget(more, 320);
	expect(editBox.x + editBox.width).toBeLessThanOrEqual(moreBox.x);
	for (const control of [
		adminPage.pages("Exercises").getByRole("button", { name: "Next page" }),
		adminPage.pages("Exercises").getByRole("combobox", { name: "Page" }),
	]) {
		await control.scrollIntoViewIfNeeded();
		await expectTouchTarget(control, 320);
	}
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);

	// The confirmation is a bottom sheet that starts on Cancel.
	await more.tap();
	await page.getByRole("menuitem", { name: "Delete" }).tap();
	const confirm = page.getByRole("dialog", { name: "Delete exercise?" });
	const cancel = confirm.getByRole("button", { name: "Cancel" });
	await expect(cancel).toBeFocused();
	const sheet = await confirm.boundingBox();
	if (!sheet) throw new Error("Confirmation is not visible");
	expect(sheet.width).toBe(320);
	expect(sheet.y + sheet.height).toBeGreaterThanOrEqual(639);
	for (const action of [
		cancel,
		confirm.getByRole("button", { name: "Delete exercise" }),
	]) {
		// Allow WebKit's sub-pixel rounding at the bottom edge.
		await expect(action).toBeInViewport({ ratio: 0.99 });
		await expectTouchTarget(action, 320);
	}
	await cancel.tap();
	await expect(confirm).toBeHidden();
	await expect(more).toBeFocused();

	await adminPage.usersTab.tap();
	const users = adminPage
		.collection("Users")
		.getByRole("list", { name: "Users" });
	const editRole = users
		.getByRole("listitem")
		.first()
		.getByRole("button", { name: /^Edit role for / });
	await expectTouchTarget(editRole, 320);
	await expect(
		adminPage
			.collection("Users")
			.getByRole("button", { name: /^More actions/ }),
	).toHaveCount(0);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(320);
});
