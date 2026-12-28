import { expect, type Locator, type Page, test } from "@playwright/test";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { pickEquipment } from "@/e2e/utils/catalog.helper";
import { expectHeaderStaysWhileRevealing } from "@/e2e/utils/journey.helper";

async function openProfile(page: Page) {
	await page.goto("/");
	const account = page.getByRole("button", { name: "Account", exact: true });
	await account.click();
	await page.getByRole("menuitem", { name: "Profile", exact: true }).click();
	const profile = page.getByRole("dialog", { name: "Profile", exact: true });
	await expect(profile).toBeVisible();
	return { account, profile };
}

async function addGym(page: Page, profile: Locator, name: string) {
	await profile.getByRole("button", { name: "Add gym", exact: true }).click();
	const form = page.getByRole("dialog", { name: "Add gym", exact: true });
	await form.getByRole("textbox", { name: "Gym name" }).fill(name);
	const [equipment] = await pickEquipment(page.request, 1);
	await form
		.getByRole("textbox", { name: "Find equipment" })
		.fill(equipment.name);
	await form.getByRole("button", { name: equipment.name, exact: true }).click();
	await form.getByRole("button", { name: "Add gym", exact: true }).click();
	await expect(
		profile.getByRole("button", { name: `Actions for ${name}` }),
	).toBeFocused();
}

/** Measure actual hit areas: at least 44 × 44 CSS px and clear of each other. */
async function expectSeparateTargets(targets: Locator[]) {
	const boxes = [];
	for (const target of targets) {
		const box = await target.boundingBox();
		if (!box) throw new Error(`${target} is not visible`);
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(
			await target.evaluate((node) => {
				// Sample each edge's midpoint, clear of rounded corners, and the center.
				const { left, top, right, bottom } = node.getBoundingClientRect();
				const x = (left + right) / 2;
				const y = (top + bottom) / 2;
				return [
					[x, y],
					[left + 3, y],
					[right - 3, y],
					[x, top + 3],
					[x, bottom - 3],
				].every(([pointX, pointY]) =>
					node.contains(document.elementFromPoint(pointX, pointY)),
				);
			}),
		).toBe(true);
		boxes.push(box);
	}
	for (const [index, a] of boxes.entries()) {
		for (const b of boxes.slice(index + 1)) {
			const overlaps =
				a.x < b.x + b.width &&
				b.x < a.x + a.width &&
				a.y < b.y + b.height &&
				b.y < a.y + a.height;
			expect(overlaps).toBe(false);
		}
	}
}

test("keeps Profile and gym form headers in view while revealing lower fields", {
	tag: "@webkit",
}, async ({ page, baseURL, isMobile }) => {
	if (!isMobile) await page.setViewportSize({ width: 390, height: 664 });
	// Compare resting positions, not the sheet's entrance.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await registerFreshUser(page, baseURL, "profile", "Profile Tester");
	const { profile } = await openProfile(page);
	await expectHeaderStaysWhileRevealing(
		profile,
		"Profile",
		profile.getByRole("radio", { name: "Dark" }),
	);

	await profile.getByRole("tab", { name: "Equipment" }).click();
	await profile.getByRole("button", { name: "Add gym", exact: true }).click();
	const form = page.getByRole("dialog", { name: "Add gym", exact: true });
	const search = form.getByRole("textbox", { name: "Find equipment" });
	for (const { name } of await pickEquipment(page.request, 4)) {
		await search.fill(name);
		await form.getByRole("button", { name, exact: true }).click();
	}
	await search.fill("a");
	await expectHeaderStaysWhileRevealing(form, "Add gym", search);
});

test("keeps a Settings draft across sections and applies appearance only on Save", async ({
	page,
	baseURL,
	hasTouch,
}) => {
	await registerFreshUser(page, baseURL, "profile", "Profile Tester");
	await page.emulateMedia({ colorScheme: "light" });
	const { account, profile } = await openProfile(page);
	const html = page.locator("html");
	await expect(html).toHaveCSS("color-scheme", "light");
	await expect(profile.getByRole("tab", { name: "Settings" })).toHaveAttribute(
		"aria-selected",
		"true",
	);

	await profile.getByRole("combobox", { name: "Default weight unit" }).click();
	await page.getByRole("option", { name: "kg", exact: true }).click();
	await profile.getByRole("radio", { name: "Dark" }).check();
	await expect(html).toHaveCSS("color-scheme", "light");

	await profile.getByRole("tab", { name: "Equipment" }).click();
	await expect(
		profile.getByRole("tab", { name: "Settings, unsaved changes" }),
	).toBeVisible();
	await expect(
		profile.getByText("Settings has unsaved changes."),
	).toBeVisible();
	await page.keyboard.press("Escape");
	if (hasTouch) await page.touchscreen.tap(2, 2);
	else await page.mouse.click(2, 2);
	await expect(profile).toBeVisible();

	await profile.getByRole("button", { name: "Review settings" }).click();
	await expect(
		profile.getByRole("combobox", { name: "Default weight unit" }),
	).toHaveText("kg");
	await profile.getByRole("button", { name: "Save settings" }).click();
	await expect(profile).toBeHidden();
	await expect(html).toHaveCSS("color-scheme", "dark");
	await expect(account).toBeFocused();

	await page.reload();
	const reopened = await openProfile(page);
	await expect(
		reopened.profile.getByRole("radio", { name: "Dark" }),
	).toBeChecked();
	await expect(
		reopened.profile.getByRole("combobox", { name: "Default weight unit" }),
	).toHaveText("kg");
});

test("sets and clears a body weight, which survives a reload", async ({
	page,
	baseURL,
}) => {
	await registerFreshUser(page, baseURL, "profile", "Profile Tester");
	const { profile } = await openProfile(page);
	const input = profile.getByRole("textbox", { name: "Body weight" });
	const unit = profile.getByRole("combobox", { name: "Body weight unit" });
	const save = profile.getByRole("button", { name: "Save settings" });
	await expect(input).toHaveValue("");

	await input.fill("0");
	await save.click();
	await expect(
		profile.getByText("Enter a body weight above 0, or leave it blank."),
	).toBeVisible();
	await expect(input).toBeFocused();

	await input.fill("80,5");
	await unit.click();
	await page.getByRole("option", { name: "kg", exact: true }).click();
	await save.click();
	await expect(profile).toBeHidden();

	await page.reload();
	await openProfile(page);
	await expect(input).toHaveValue("80.5");
	await expect(unit).toHaveText("kg");

	await input.clear();
	await save.click();
	await expect(profile).toBeHidden();

	await page.reload();
	await openProfile(page);
	await expect(input).toHaveValue("");
});

test("manages gyms in one overlay with default and last-gym guards", async ({
	page,
	baseURL,
}) => {
	await registerFreshUser(page, baseURL, "profile", "Profile Tester");
	const { account, profile } = await openProfile(page);
	await profile.getByRole("tab", { name: "Equipment" }).click();
	await expect(profile.getByText("No gyms yet.")).toBeVisible();

	await addGym(page, profile, "Home rack");
	await expect(page.getByRole("dialog")).toHaveCount(1);
	await profile.getByRole("button", { name: "Actions for Home rack" }).click();
	await page.getByRole("menuitem", { name: "Delete gym" }).click();
	const guard = page.getByRole("dialog", { name: "Delete Home rack?" });
	await expect(
		guard.getByText(
			"Home rack is your only gym, so it can’t be deleted. Add another gym first, then delete this one.",
		),
	).toBeVisible();
	await expect(guard.getByRole("button", { name: "Delete gym" })).toHaveCount(
		0,
	);
	await guard.getByRole("button", { name: "Back to gyms" }).click();
	await expect(
		profile.getByRole("button", { name: "Actions for Home rack" }),
	).toBeFocused();

	await addGym(page, profile, "Travel");
	await profile.getByRole("button", { name: "Actions for Travel" }).click();
	await page.getByRole("menuitem", { name: "Set as default" }).click();
	await expect(
		profile.getByText("Travel is now your default gym."),
	).toBeVisible();
	const gyms = profile.getByRole("list", { name: "Gyms" });
	await expect(
		gyms.getByRole("listitem").filter({ hasText: "Travel" }),
	).toContainText("Default");
	await profile.getByRole("button", { name: "Actions for Travel" }).click();
	await expect(
		page.getByRole("menuitem", { name: "Set as default" }),
	).toHaveCount(0);
	await page.getByRole("menuitem", { name: "Edit gym" }).click();
	const edit = page.getByRole("dialog", { name: "Edit gym" });
	await expect(page.getByRole("dialog")).toHaveCount(1);
	await edit.getByRole("textbox", { name: "Gym name" }).fill("Travel bag");
	await edit.getByRole("button", { name: "Save gym" }).click();
	await expect(
		profile.getByRole("button", { name: "Actions for Travel bag" }),
	).toBeFocused();

	await profile.getByRole("button", { name: "Actions for Travel bag" }).click();
	await page.getByRole("menuitem", { name: "Delete gym" }).click();
	const confirm = page.getByRole("dialog", { name: "Delete Travel bag?" });
	await expect(confirm).toContainText(
		"This permanently removes Travel bag and its equipment list (1 item).",
	);
	await expect(confirm).toContainText("It’s your default gym.");
	await confirm.getByRole("button", { name: "Delete gym" }).click();
	await expect(
		profile.getByRole("button", { name: "Actions for Home rack" }),
	).toBeFocused();
	await expect(profile.getByText("Travel bag deleted.")).toBeVisible();
	await expect(gyms.getByRole("listitem")).toHaveCount(1);
	await expect(gyms).not.toContainText("Default");

	await page.keyboard.press("Escape");
	await expect(profile).toBeHidden();
	await expect(account).toBeFocused();
});

test("explains data operations and reports export and import inline", async ({
	page,
	baseURL,
}) => {
	await registerFreshUser(page, baseURL, "profile", "Profile Tester");
	const { profile } = await openProfile(page);
	await profile.getByRole("tab", { name: "Data" }).click();
	const exporting = profile.getByRole("region", { name: "Export data" });
	const importing = profile.getByRole("region", { name: "Import data" });
	await expect(
		exporting.getByRole("button", { name: "Export JSON" }),
	).toHaveAccessibleDescription(/gym configurations/);
	await expect(importing).toContainText(
		"Gyms in a JSON export aren’t restored.",
	);
	await expect(importing).toContainText(
		"Profile settings in a JSON export, including body weight, aren’t restored.",
	);

	const download = page.waitForEvent("download");
	await exporting.getByRole("button", { name: "Export JSON" }).click();
	expect((await download).suggestedFilename()).toMatch(
		/^openfit-export.*\.json$/,
	);
	await expect(exporting.getByRole("status")).toContainText(
		"JSON export downloaded as openfit-export",
	);

	const choose = importing.getByRole("button", { name: "Choose file" });
	const invalid = page.waitForEvent("filechooser");
	await choose.click();
	await (await invalid).setFiles({
		name: "invalid.csv",
		mimeType: "text/csv",
		buffer: Buffer.from("Date,Reps\n2026-04-01,8\n"),
	});
	await expect(importing.getByRole("status")).toContainText(
		'Couldn\'t import invalid.csv: CSV header is missing a required "Exercise"',
	);
	await expect(
		importing.getByRole("button", { name: "Retry importing invalid.csv" }),
	).toBeVisible();

	const valid = page.waitForEvent("filechooser");
	await choose.click();
	await (await valid).setFiles({
		name: "strong.csv",
		mimeType: "text/csv",
		buffer: Buffer.from(
			"Date,Workout Name,Exercise Name,Set Order,Weight,Reps\n2026-04-01 07:00:00,Profile import,Profile import press,1,95,8\n",
		),
	});
	await expect(importing.getByRole("status")).toHaveText(
		"strong.csv: Imported 1 session, 1 custom exercise created.",
	);
	await expect(choose).toBeEnabled();
});

test.describe("wide touch layout", { tag: "@webkit" }, () => {
	test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

	test("keeps Profile targets at least 44 px and apart", async ({
		page,
		baseURL,
	}) => {
		await registerFreshUser(page, baseURL, "profile", "Profile Tester");
		const { profile } = await openProfile(page);
		await expectSeparateTargets(await profile.getByRole("tab").all());
		await profile.getByRole("tab", { name: "Equipment" }).tap();
		await addGym(page, profile, "Studio");
		await addGym(page, profile, "Garage");
		await expectSeparateTargets([
			profile.getByRole("button", { name: "Add gym", exact: true }),
			profile.getByRole("button", { name: "Actions for Studio" }),
			profile.getByRole("button", { name: "Actions for Garage" }),
		]);
		await profile.getByRole("button", { name: "Actions for Garage" }).tap();
		await expectSeparateTargets(await page.getByRole("menuitem").all());
		await page.keyboard.press("Escape");
		await profile.getByRole("tab", { name: "Data" }).tap();
		await expectSeparateTargets([
			profile.getByRole("button", { name: "Export JSON" }),
			profile.getByRole("button", { name: "Export CSV" }),
			profile.getByRole("button", { name: "Choose file" }),
		]);
	});
});
