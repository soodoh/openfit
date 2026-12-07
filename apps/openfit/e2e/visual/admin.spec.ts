import { expect, type Page, test } from "@playwright/test";
import {
	preferTheme,
	settle,
	type Theme,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";

const catalog = [
	[
		"Assisted Pull-Up",
		"beginner",
		"Strength",
		"Pull-Up Bar",
		["Lats", "Biceps"],
	],
	[
		"Barbell Bench Press",
		"intermediate",
		"Strength",
		"Barbell",
		["Chest", "Triceps"],
	],
	["Cable Seated Row", "beginner", "Strength", "Cable Machine", ["Lats"]],
	["Double-Under", "expert", "Plyometrics", "Jump Rope", ["Calves"]],
	[
		"Dumbbell Bulgarian Split Squat",
		"intermediate",
		"Strength",
		"Dumbbells",
		["Quadriceps", "Glutes"],
	],
	[
		"Kneeling Single-Arm Cable Lat Pulldown",
		"intermediate",
		"Strength",
		"Cable Machine",
		["Lats"],
	],
	["Walk", "beginner", "Cardio", undefined, []],
] as const;

/**
 * The first registered user in the disposable visual database is an administrator.
 * Each case creates its own exercises and lookups and removes them afterward.
 */
async function withAdminFixture(
	page: Page,
	baseURL: string | undefined,
	theme: Theme,
	capture: () => Promise<void>,
): Promise<void> {
	await withVisualUser(
		page,
		baseURL,
		{ prefix: "admin", theme },
		async ({ lookup, catalogExercise }) => {
			for (const [name, level, category, equipment, muscles] of catalog) {
				const primaryMuscleIds: string[] = [];
				for (const muscle of muscles) {
					primaryMuscleIds.push(await lookup("muscleGroups", muscle));
				}
				await catalogExercise({
					name,
					level,
					categoryId: await lookup("categories", category),
					...(equipment
						? { equipmentId: await lookup("equipment", equipment) }
						: {}),
					primaryMuscleIds,
					secondaryMuscleIds: [],
					instructions: [],
				});
			}

			await preferTheme(page, theme);
			await page.goto("/admin");
			await expect(
				page.getByRole("navigation", { name: "Exercises pages" }),
			).toHaveText(/Showing 1–7 of 7/);
			await settle(page, theme);
			await capture();
		},
	);
}

test("exercise ledger on desktop in light", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The ledger table is a desktop reference.",
	);
	await withAdminFixture(page, baseURL, "light", async () => {
		await expect(
			page.getByRole("table", { name: "Exercises" }).getByRole("row"),
		).toHaveCount(8);
		await expect(page).toHaveScreenshot("admin-ledger-light.png");
	});
});

test("exercise touch rows on a phone in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"Touch rows are a narrow-layout reference.",
	);
	await withAdminFixture(page, baseURL, "dark", async () => {
		const rows = page
			.getByRole("list", { name: "Exercises" })
			.getByRole("listitem");
		await expect(rows).toHaveCount(7);
		// Scroll as a phone user would, so the fixed tabs sit below the paging.
		await page.evaluate(() =>
			window.scrollTo(0, document.documentElement.scrollHeight),
		);
		await expect(rows.first()).toBeInViewport();
		await expect(
			page.getByRole("navigation", { name: "Exercises pages" }),
		).toBeInViewport({ ratio: 1 });
		await expect(page).toHaveScreenshot("admin-touch-rows-dark.png");
	});
});
