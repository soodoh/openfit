import { expect, type Locator, type Page, test } from "@playwright/test";
import {
	preferTheme,
	settle,
	type Theme,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";

/** Each case registers its own user and removes it, with its gyms and lookups. */
async function withProfileFixture(
	page: Page,
	baseURL: string | undefined,
	theme: Theme,
	capture: (profile: Locator) => Promise<void>,
): Promise<void> {
	await withVisualUser(
		page,
		baseURL,
		{ prefix: "profile", theme },
		async ({ post, lookup }) => {
			const reps = await lookup("repetitionUnits", "Repetitions");
			await lookup("repetitionUnits", "Seconds");
			const lb = await lookup("weightUnits", "lb");
			await lookup("weightUnits", "kg");
			const equipment = [];
			for (const name of [
				"Barbell",
				"Bench",
				"Cable machine",
				"Dumbbells",
				"Squat rack",
			]) {
				equipment.push(await lookup("equipment", name));
			}
			const downtown = await post<{ id: string }>("/api/gyms", {
				name: "Downtown Strength",
				equipmentIds: equipment,
			});
			await post("/api/gyms", {
				name: "Home gym",
				equipmentIds: [equipment[3]],
			});
			await expect(
				await page.request.patch("/api/user-profile", {
					data: {
						theme,
						defaultGymId: downtown.id,
						defaultRepetitionUnitId: reps,
						defaultWeightUnitId: lb,
					},
				}),
			).toBeOK();

			await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
			await preferTheme(page, theme);
			await page.goto("/exercises");
			await expect(page.locator("html")).toHaveClass(
				new RegExp(`\\b${theme}\\b`),
			);
			await page.getByRole("button", { name: "Account", exact: true }).click();
			await page
				.getByRole("menuitem", { name: "Profile", exact: true })
				.click();
			const profile = page.getByRole("dialog", {
				name: "Profile",
				exact: true,
			});
			await expect(
				profile.getByRole("combobox", { name: "Default weight unit" }),
			).toHaveText("lb");
			await settle(page, theme);
			await capture(profile);
		},
	);
}

test("Profile sheet with a Settings draft on a phone in light", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The Profile sheet is a narrow-layout reference.",
	);
	await withProfileFixture(page, baseURL, "light", async (profile) => {
		await profile.getByRole("radio", { name: "Dark" }).check();
		// Checking while the sheet slides in can scroll it, so put it back at the top.
		await profile
			.getByRole("group", { name: "Workout defaults" })
			.evaluate((fields) => fields.scrollIntoView({ block: "center" }));
		await expect(
			profile.getByRole("tab", { name: "Settings, unsaved changes" }),
		).toBeVisible();
		// Appearance waits for Save, so the draft is captured in the saved palette.
		await expect(page.locator("html")).toHaveClass(/\blight\b/);
		await expect(page).toHaveScreenshot("profile-settings-draft-light.png");
	});
});

test("Profile sections on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The section rail is a desktop dialog reference.",
	);
	await withProfileFixture(page, baseURL, "dark", async (profile) => {
		await profile.getByRole("tab", { name: "Equipment" }).click();
		await expect(
			profile.getByRole("list", { name: "Gyms" }).getByRole("listitem"),
		).toHaveCount(2);
		await expect.soft(page).toHaveScreenshot("profile-equipment-dark.png");

		await profile.getByRole("tab", { name: "Data" }).click();
		await expect(
			profile.getByRole("region", { name: "Import data" }),
		).toBeVisible();
		await expect.soft(page).toHaveScreenshot("profile-data-dark.png");
	});
});
