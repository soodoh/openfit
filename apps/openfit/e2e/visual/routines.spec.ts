import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import type { WorkoutSetMutationResult } from "@/lib/api-types";

const now = new Date("2026-04-08T12:00:00Z");

/**
 * Each case registers its own user with one routine and removes it, with its lookups,
 * then opens the Lower body day in the builder.
 */
async function withRoutineBuilder(
	page: Page,
	baseURL: string | undefined,
	theme: "light" | "dark",
	capture: (builder: Locator) => Promise<void>,
): Promise<void> {
	const database = process.env.DATABASE_URL;
	if (!database?.startsWith("file:") || !database.endsWith("/visual.sqlite")) {
		throw new Error(
			"Use the disposable database in scripts/visual-test.sh app",
		);
	}
	const email = `visual-routines-${randomUUID()}@example.com`;
	const lookupIds: string[] = [];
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
		const categoryId = await lookup("categories", "Strength");
		const muscleId = await lookup("muscleGroups", "Quadriceps");
		const reps = await lookup("repetitionUnits", "Reps");
		const lb = await lookup("weightUnits", "lbs");
		const exercise = (name: string) =>
			post<{ id: string }>("/api/exercises", {
				name,
				level: "beginner",
				categoryId,
				primaryMuscleIds: [muscleId],
			});
		const squat = await exercise("Barbell Back Squat");
		const hinge = await exercise("Romanian Deadlift");
		const lunge = await exercise("Walking Lunge");
		const calf = await exercise("Standing Calf Raise");

		const routine = await post<{ id: string }>("/api/routines", {
			name: "Strength foundations",
			description: "A four-day rotation for simple, repeatable strength work.",
		});
		const day = (description: string, weekdays: number[]) =>
			post<{ id: string }>("/api/routine-days", {
				routineId: routine.id,
				description,
				weekdays,
			});
		await day("Upper body · Push + pull", [1]);
		const lower = await day("Lower body · Squat focus", [2, 5]);
		await day("Upper body · Shoulders + back", [4]);
		await day("Conditioning", []);
		const group = async (
			exerciseId: string,
			loads: [number, number][],
			type = "NORMAL",
		) => {
			const created = await post<{
				id: string;
				sets: WorkoutSetMutationResult[];
			}>("/api/set-groups", {
				routineDayId: lower.id,
				exerciseId,
				type,
				numSets: loads.length,
			});
			for (const [index, set] of created.sets.entries()) {
				await expect(
					await page.request.patch(`/api/sets/${set.id}`, {
						data: {
							weight: loads[index][0],
							reps: loads[index][1],
							repetitionUnitId: reps,
							weightUnitId: lb,
						},
					}),
				).toBeOK();
			}
			return created;
		};
		await group(squat.id, [
			[185, 5],
			[205, 5],
			[225, 3],
		]);
		await group(hinge.id, [
			[135, 8],
			[155, 8],
		]);
		const superset = await group(lunge.id, [[40, 10]], "SUPERSET");
		await post("/api/sets", {
			setGroupId: superset.id,
			exerciseId: calf.id,
			reps: 12,
			weight: 90,
			repetitionUnitId: reps,
			weightUnitId: lb,
		});

		await page.clock.setFixedTime(now);
		await page.addInitScript(
			(preference) => localStorage.setItem("theme", preference),
			theme,
		);
		await page.goto("/routines");
		await page
			.getByRole("button", { name: "Build routine: Strength foundations" })
			.click();
		const builder = page.getByRole("dialog", {
			name: "Build routine: Strength foundations",
		});
		await builder
			.getByRole("navigation", { name: "Workout days" })
			.getByRole("button", { name: /Lower body/ })
			.click();
		await builder.getByRole("button", { name: /^Barbell Back Squat/ }).click();
		await expect(
			builder.getByRole("button", { name: "Move set 3 in Barbell Back Squat" }),
		).toBeVisible();
		await expect(page.locator("html")).toHaveClass(
			new RegExp(`\\b${theme}\\b`),
		);
		await page.evaluate(async () => {
			const logo = new Image();
			logo.src = "/logo.svg";
			await logo.decode();
			await document.fonts.ready;
		});
		await capture(builder);
	} finally {
		execFileSync("bun", [
			"-e",
			`
			import { Database } from "bun:sqlite";
			const database = new Database(process.argv[1], { create: false });
			database.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
			database.run("DELETE FROM users WHERE email = ?", [process.argv[2]]);
			for (const table of ["categories", "muscle_groups", "repetition_units", "weight_units"]) {
				for (const id of process.argv.slice(3)) database.run("DELETE FROM " + table + " WHERE id = ?", [id]);
			}
			database.close();
		`,
			database.slice(5),
			email,
			...lookupIds,
		]);
	}
}

test("day editor on a phone in light", async ({ page, baseURL }, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The single-day editor is a narrow-layout reference.",
	);
	await withRoutineBuilder(page, baseURL, "light", async (builder) => {
		await expect(
			builder.getByRole("button", { name: "All days", exact: true }),
		).toBeVisible();
		await expect(page).toHaveScreenshot("routines-day-editor-light.png");
	});
});

test("split workspace on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"The day rail and workspace are a desktop reference.",
	);
	await withRoutineBuilder(page, baseURL, "dark", async (builder) => {
		await expect(
			builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ }),
		).toHaveAttribute("aria-current", "true");
		const lastSet = builder.getByRole("button", {
			name: "Move set 3 in Barbell Back Squat",
		});
		// The group opens with a height animation that clips its sets until it ends, so
		// scrollIntoViewIfNeeded scrolled by however far the animation had got. Let it
		// finish, then scroll the workspace as a lifter would, the same way every run.
		await builder.evaluate((dialog) =>
			Promise.all(
				dialog
					.getAnimations({ subtree: true })
					.filter(
						(animation) =>
							animation.effect?.getComputedTiming().iterations !== Infinity,
					)
					.map((animation) => animation.finished),
			),
		);
		await lastSet.evaluate((grip) => grip.scrollIntoView({ block: "center" }));
		await expect(lastSet).toBeInViewport({ ratio: 1 });
		await expect(page).toHaveScreenshot("routines-split-workspace-dark.png");
	});
});
