import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import type { WorkoutSetMutationResult } from "@/lib/api-types";

const BENCH = "Barbell Bench Press";

/**
 * Each case registers its own (first, so administrator) user and removes it with its workouts,
 * custom exercise, catalog exercises and lookups.
 */
async function withExercisesFixture(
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
	const email = `visual-exercises-${randomUUID()}@example.com`;
	const lookupIds: string[] = [];
	const exerciseIds: string[] = [];
	const post = async <T>(
		path: string,
		data: Record<string, unknown>,
	): Promise<T> => {
		const response = await page.request.post(path, { data });
		await expect(response).toBeOK();
		return response.json();
	};
	const lookup = async (type: string, name: string) => {
		const { id } = await post<{ id: string }>("/api/admin/lookups", {
			type,
			name,
		});
		lookupIds.push(id);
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
		const strength = await lookup("categories", "Strength");
		const muscles: Record<string, string> = {};
		for (const name of ["Chest", "Shoulders", "Lats", "Quadriceps", "Triceps"])
			muscles[name] = await lookup("muscleGroups", name);
		const equipment: Record<string, string> = {};
		for (const name of ["Barbell", "Cable", "Dumbbell"])
			equipment[name] = await lookup("equipment", name);
		const reps = await lookup("repetitionUnits", "Reps");
		const lb = await lookup("weightUnits", "lbs");

		const catalog = async (
			name: string,
			fields: Record<string, unknown>,
		): Promise<string> => {
			const { id } = await post<{ id: string }>("/api/admin/exercises", {
				name,
				level: "beginner",
				categoryId: strength,
				...fields,
			});
			exerciseIds.push(id);
			return id;
		};
		const bench = await catalog(BENCH, {
			level: "intermediate",
			equipmentId: equipment.Barbell,
			force: "push",
			mechanic: "compound",
			primaryMuscleIds: [muscles.Chest],
			secondaryMuscleIds: [muscles.Shoulders, muscles.Triceps],
			instructions: [
				"Lie back on a flat bench and grip the bar just wider than your shoulders.",
				"Lower the bar to your mid-chest, then press it back up.",
			],
		});
		await catalog("Barbell Back Squat", {
			equipmentId: equipment.Barbell,
			primaryMuscleIds: [muscles.Quadriceps],
		});
		await catalog("Dumbbell Shoulder Press", {
			equipmentId: equipment.Dumbbell,
			primaryMuscleIds: [muscles.Shoulders],
		});
		await catalog("Lat Pulldown", {
			level: "intermediate",
			equipmentId: equipment.Cable,
			primaryMuscleIds: [muscles.Lats],
		});
		await catalog("Push-Up", { primaryMuscleIds: [muscles.Chest] });
		await post("/api/exercises", {
			name: "Half-kneeling Landmine Press",
			level: "beginner",
			categoryId: strength,
			primaryMuscleIds: [muscles.Shoulders],
		});

		const sessions: Array<[start: string, weight: number, reps: number]> = [
			["2026-03-12T17:00:00Z", 155, 8],
			["2026-03-20T17:00:00Z", 165, 6],
			["2026-03-27T17:00:00Z", 175, 5],
			["2026-04-03T17:00:00Z", 170, 5],
		];
		for (const [start, weight, count] of sessions) {
			const session = await post<{ id: string }>("/api/sessions", {
				name: "Push day",
				startTime: Date.parse(start),
				endTime: Date.parse(start) + 50 * 60_000,
			});
			const group = await post<{ sets: WorkoutSetMutationResult[] }>(
				"/api/set-groups",
				{ sessionId: session.id, exerciseId: bench, numSets: 2 },
			);
			for (const [index, set] of group.sets.entries()) {
				await expect(
					await page.request.patch(`/api/sets/${set.id}`, {
						data: {
							completed: true,
							reps: count + index,
							weight: weight - index * 10,
							repetitionUnitId: reps,
							weightUnitId: lb,
						},
					}),
				).toBeOK();
			}
		}

		await page.clock.setFixedTime(new Date("2026-04-08T12:00:00Z"));
		await page.addInitScript(
			(preference) => localStorage.setItem("theme", preference),
			theme,
		);
		await page.goto("/exercises");
		await expect(
			page
				.getByRole("list", { name: "Exercises", exact: true })
				.getByRole("listitem"),
		).toHaveCount(6);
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
			const database = new Database(process.argv[1], { create: false });
			database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
			database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
			const [exercises, lookups] = JSON.parse(process.argv[3]);
			for (const id of exercises) database.run("DELETE FROM exercises WHERE id = ?", [id]);
			for (const table of ["categories", "muscle_groups", "equipment", "repetition_units", "weight_units"]) {
				for (const id of lookups) database.run("DELETE FROM " + table + " WHERE id = ?", [id]);
			}
			database.close();
		`,
			database.slice(5),
			email,
			JSON.stringify([exerciseIds, lookupIds]),
		]);
	}
}

test("Exercises filter sheet on a phone in light", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The Filters sheet is a narrow-layout reference.",
	);
	await withExercisesFixture(page, baseURL, "light", async () => {
		await page
			.getByRole("searchbox", { name: "Search exercises" })
			.fill("press");
		await page.getByRole("button", { name: "Filters", exact: true }).click();
		const sheet = page.getByRole("dialog", { name: "Filters" });
		await sheet.getByRole("combobox", { name: "Equipment" }).click();
		await page.getByRole("option", { name: "Barbell", exact: true }).click();
		await sheet.getByRole("button", { name: "Apply filters" }).click();
		await expect(
			page.getByRole("button", { name: "Filters, 1 applied" }),
		).toBeFocused();
		await expect(
			page
				.getByRole("list", { name: "Exercises", exact: true })
				.getByRole("listitem"),
		).toHaveCount(1);

		await page.getByRole("button", { name: "Filters, 1 applied" }).click();
		await sheet.getByRole("combobox", { name: "Muscle" }).click();
		await page.getByRole("option", { name: "Chest", exact: true }).click();
		await expect(sheet.getByRole("combobox", { name: "Muscle" })).toHaveText(
			"Chest",
		);
		await expect(page).toHaveScreenshot("exercises-filter-sheet-light.png");
	});
});

test("Exercise detail on History on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The centered detail dialog is a desktop reference.",
	);
	await withExercisesFixture(page, baseURL, "dark", async () => {
		await expect(
			page.getByRole("complementary", { name: "Filters" }),
		).toBeVisible();
		await page
			.getByRole("button", { name: `History for ${BENCH}`, exact: true })
			.click();
		const detail = page.getByRole("dialog", { name: BENCH, exact: true });
		await expect(detail.getByRole("tab", { name: "History" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(
			detail.getByRole("heading", { name: "Recent sessions" }),
		).toBeVisible();
		await expect(page).toHaveScreenshot("exercises-history-dark.png");
	});
});
