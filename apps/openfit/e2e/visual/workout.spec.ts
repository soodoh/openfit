import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { WorkoutSetMutationResult } from "@/lib/api-types";

const now = new Date("2026-04-08T12:00:00Z");

for (const theme of ["light", "dark"] as const) {
	test(`active workout in ${theme}`, async ({ page, baseURL }, testInfo) => {
		const database = process.env.DATABASE_URL;
		if (
			!database?.startsWith("file:") ||
			!database.endsWith("/visual.sqlite")
		) {
			throw new Error(
				"Use the disposable database in scripts/visual-test.sh app",
			);
		}
		const email = `visual-workout-${randomUUID()}@example.com`;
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
			const muscleId = await lookup("muscleGroups", "Back");
			const reps = await lookup("repetitionUnits", "Reps");
			const seconds = await lookup("repetitionUnits", "Seconds");
			const lb = await lookup("weightUnits", "lbs");
			const kg = await lookup("weightUnits", "kg");
			const [row, hold] = await Promise.all(
				["Barbell Row", "Single-leg Isometric Calf Raise"].map((name) =>
					post<{ id: string }>("/api/exercises", {
						name,
						level: "beginner",
						categoryId,
						primaryMuscleIds: [muscleId],
					}),
				),
			);
			const previous = await post<{ id: string }>("/api/sessions", {
				name: "Previous strength workout",
				startTime: Date.parse("2026-04-04T11:20:00Z"),
				endTime: Date.parse("2026-04-04T12:10:00Z"),
			});
			const history = await post<{ sets: WorkoutSetMutationResult[] }>(
				"/api/set-groups",
				{
					sessionId: previous.id,
					exerciseId: row.id,
					numSets: 1,
				},
			);
			await expect(
				await page.request.patch(`/api/sets/${history.sets[0].id}`, {
					data: {
						weight: 130,
						reps: 8,
						weightUnitId: lb,
						repetitionUnitId: reps,
					},
				}),
			).toBeOK();
			const { id } = await post<{ id: string }>("/api/sessions", {
				name: "Tempo strength",
				startTime: Date.parse("2026-04-08T11:22:00Z"),
			});
			const group = await post<{
				id: string;
				sets: WorkoutSetMutationResult[];
			}>("/api/set-groups", {
				sessionId: id,
				type: "SUPERSET",
				exerciseId: row.id,
				numSets: 1,
			});
			await expect(
				await page.request.patch(`/api/sets/${group.sets[0].id}`, {
					data: {
						completed: true,
						reps: 8,
						weight: 135,
						repetitionUnitId: reps,
						weightUnitId: lb,
					},
				}),
			).toBeOK();
			await post("/api/sets", {
				setGroupId: group.id,
				exerciseId: hold.id,
				reps: 45,
				weight: 10,
				repetitionUnitId: seconds,
				weightUnitId: kg,
			});
			const third = await post<{ id: string }>("/api/sets", {
				setGroupId: group.id,
				exerciseId: row.id,
				reps: 8,
				weight: 65,
				repetitionUnitId: reps,
				weightUnitId: kg,
			});
			await expect(
				await page.request.patch(`/api/sets/${third.id}`, {
					data: { completed: true },
				}),
			).toBeOK();

			await page.clock.setFixedTime(now);
			await page.addInitScript(
				(preference) => localStorage.setItem("theme", preference),
				theme,
			);
			await page.goto("/workout");
			const active = page.getByRole("main", { name: "Active workout" });
			await expect(
				active.getByRole("heading", { name: "Tempo strength" }),
			).toBeVisible();
			await expect(
				active
					.getByRole("group", {
						name: "Round 1 · Single-leg Isometric Calf Raise",
					})
					.getByText("Next", { exact: true }),
			).toBeVisible();
			await expect(
				active
					.getByRole("group", { name: "Round 1 · Barbell Row" })
					.getByText("Previous: 130 lbs × 8"),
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
			await expect(page).toHaveScreenshot(`active-workout-${theme}.png`);

			if (theme === "dark" && testInfo.project.name === "chromium-phone-390") {
				await active
					.getByRole("button", { name: "Finish", exact: true })
					.click();
				const review = page.getByRole("dialog", { name: "Finish Workout" });
				await expect(
					review.getByText("1 set is unlogged.", { exact: false }),
				).toBeVisible();
				await expect(review.getByText("1,080 lbs · 520 kg")).toBeVisible();
				await expect(page).toHaveScreenshot("finish-review-dark.png");
			}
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
	});
}
