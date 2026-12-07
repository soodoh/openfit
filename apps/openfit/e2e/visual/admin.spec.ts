import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

const lookupTables = {
	categories: "categories",
	equipment: "equipment",
	muscleGroups: "muscle_groups",
} as const;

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
	theme: "light" | "dark",
	capture: () => Promise<void>,
): Promise<void> {
	const database = process.env.DATABASE_URL;
	if (!database?.startsWith("file:") || !database.endsWith("/visual.sqlite")) {
		throw new Error(
			"Use the disposable database in scripts/visual-test.sh app",
		);
	}
	const email = `visual-admin-${randomUUID()}@example.com`;
	const exerciseIds: string[] = [];
	const lookupIds: Record<keyof typeof lookupTables, Map<string, string>> = {
		categories: new Map(),
		equipment: new Map(),
		muscleGroups: new Map(),
	};
	const post = async <T>(
		path: string,
		data: Record<string, unknown>,
	): Promise<T> => {
		const response = await page.request.post(path, { data });
		await expect(response).toBeOK();
		return response.json();
	};
	const lookup = async (type: keyof typeof lookupTables, name: string) => {
		const existing = lookupIds[type].get(name);
		if (existing) return existing;
		const { id } = await post<{ id: string }>("/api/admin/lookups", {
			type,
			name,
		});
		lookupIds[type].set(name, id);
		return id;
	};
	try {
		await expect(
			await page.request.post("/api/auth/sign-up/email", {
				headers: { origin: baseURL ?? "" },
				data: { email, name: "Tempo", password: "visual-test-only-password" },
			}),
		).toBeOK();
		await expect(
			await page.request.patch("/api/user-profile", { data: { theme } }),
		).toBeOK();
		for (const [name, level, category, equipment, muscles] of catalog) {
			const primaryMuscleIds: string[] = [];
			for (const muscle of muscles) {
				primaryMuscleIds.push(await lookup("muscleGroups", muscle));
			}
			const { id } = await post<{ id: string }>("/api/admin/exercises", {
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
			exerciseIds.push(id);
		}

		await page.addInitScript(
			(preference) => localStorage.setItem("theme", preference),
			theme,
		);
		await page.goto("/admin");
		await expect(
			page.getByRole("navigation", { name: "Exercises pages" }),
		).toHaveText(/Showing 1–7 of 7/);
		await expect(page.locator("html")).toHaveClass(
			new RegExp(`\\b${theme}\\b`),
		);
		await page.evaluate(async () => {
			const logo = new Image();
			logo.src = "/logo.svg";
			await logo.decode();
			await document.fonts.ready;
		});
		await capture();
	} finally {
		execFileSync("bun", [
			"-e",
			`
			import { Database } from "bun:sqlite";
			const [file, email, exercises, lookups] = process.argv.slice(1);
			const database = new Database(file, { create: false });
			database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
			database.run("DELETE FROM users WHERE email = ?", [email]);
			for (const id of JSON.parse(exercises)) database.run("DELETE FROM exercises WHERE id = ?", [id]);
			for (const [table, ids] of JSON.parse(lookups)) {
				for (const id of ids) database.run("DELETE FROM " + table + " WHERE id = ?", [id]);
			}
			database.close();
		`,
			database.slice(5),
			email,
			JSON.stringify(exerciseIds),
			JSON.stringify(
				Object.entries(lookupIds).map(([type, ids]) => [
					lookupTables[type as keyof typeof lookupTables],
					[...ids.values()],
				]),
			),
		]);
	}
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
