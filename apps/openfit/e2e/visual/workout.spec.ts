import { expect, test } from "@playwright/test";
import {
	preferTheme,
	settle,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";
import type { WorkoutSession } from "@/lib/types";

const now = new Date("2026-04-08T12:00:00Z");

for (const theme of ["light", "dark"] as const) {
	test(`active workout in ${theme}`, async ({ page, baseURL }, testInfo) => {
		await withVisualUser(
			page,
			baseURL,
			{ prefix: "workout", theme },
			async ({ post, lookup }) => {
				const categoryId = await lookup("categories", "Strength");
				const muscleId = await lookup("muscleGroups", "Back");
				const reps = await lookup("repetitionUnits", "Repetitions");
				const seconds = await lookup("repetitionUnits", "Seconds");
				const lb = await lookup("weightUnits", "lb");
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
				const {
					setGroups: [history],
				} = await post<WorkoutSession>("/api/set-groups", {
					sessionId: previous.id,
					exerciseId: row.id,
					numSets: 1,
				});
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
				const {
					setGroups: [group],
				} = await post<WorkoutSession>("/api/set-groups", {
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
				const {
					setGroups: [updatedGroup],
				} = await post<WorkoutSession>("/api/sets", {
					setGroupId: group.id,
					exerciseId: row.id,
					reps: 8,
					weight: 65,
					repetitionUnitId: reps,
					weightUnitId: kg,
				});
				await expect(
					await page.request.patch(`/api/sets/${updatedGroup.sets[2].id}`, {
						data: { completed: true },
					}),
				).toBeOK();

				await page.clock.setFixedTime(now);
				await preferTheme(page, theme);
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
						.getByText("Previous: 130 lb × 8"),
				).toBeVisible();
				await settle(page, theme);
				await expect.soft(page).toHaveScreenshot(`active-workout-${theme}.png`);

				if (
					theme === "dark" &&
					testInfo.project.name === "chromium-phone-390"
				) {
					await active
						.getByRole("button", { name: "Finish", exact: true })
						.click();
					const review = page.getByRole("dialog", { name: "Finish Workout" });
					await expect(
						review.getByText("1 set is unlogged.", { exact: false }),
					).toBeVisible();
					await expect(review.getByText("1,080 lb · 520 kg")).toBeVisible();
					await expect.soft(page).toHaveScreenshot("finish-review-dark.png");
				}
			},
		);
	});
}
