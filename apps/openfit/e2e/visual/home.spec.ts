import { expect, type Page, test } from "@playwright/test";
import {
	preferTheme,
	runSqlite,
	settle,
	type Theme,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";
import type { DashboardAnalytics, DashboardStats } from "@/lib/types";

// A Wednesday, so routine days scheduled for weekday 3 are today's workouts.
const now = new Date("2026-04-08T12:00:00Z");

for (const [project, theme] of [
	["chromium-phone-390", "light"],
	["chromium-desktop-1280", "dark"],
] as const) {
	test(`guest landing in ${theme}`, async ({ page }, testInfo) => {
		test.skip(
			testInfo.project.name !== project,
			`The ${theme} guest landing is the ${project} reference.`,
		);
		await page.clock.setFixedTime(now);
		await preferTheme(page, theme);
		await page.goto("/");
		await expect(
			page.getByRole("figure", { name: "Example workout: Upper Body A" }),
		).toBeVisible();
		await settle(page, theme);
		await expect(page).toHaveScreenshot(`home-guest-${theme}.png`, {
			fullPage: true,
		});
	});
}

/**
 * Registers its own user with a scheduled routine and finished workouts, and
 * removes the user afterward. Stats and analytics are computed against the
 * server's real clock, so they are fulfilled with fixed payloads.
 */
async function withDashboardFixture(
	page: Page,
	baseURL: string | undefined,
	theme: Theme,
	capture: () => Promise<void>,
): Promise<void> {
	await withVisualUser(
		page,
		baseURL,
		{ prefix: "home", theme },
		async ({ post, lookup }) => {
			const categoryId = await lookup("categories", "Strength");
			const chest = await lookup("muscleGroups", "Chest");
			const quads = await lookup("muscleGroups", "Quadriceps");
			// Set groups need the default units.
			await lookup("repetitionUnits", "Repetitions");
			await lookup("weightUnits", "lb");
			const bench = await post<{ id: string }>("/api/exercises", {
				name: "Barbell Bench Press",
				level: "beginner",
				categoryId,
				primaryMuscleIds: [chest],
			});
			const squat = await post<{ id: string }>("/api/exercises", {
				name: "Back Squat",
				level: "beginner",
				categoryId,
				primaryMuscleIds: [quads],
			});
			const routine = await post<{ id: string }>("/api/routines", {
				name: "Upper / Lower",
			});
			const dayIds: string[] = [];
			for (const [description, exercises] of [
				["Upper A", [bench.id, squat.id]],
				["Lower A", [squat.id]],
			] as const) {
				const day = await post<{ id: string }>("/api/routine-days", {
					routineId: routine.id,
					description,
					weekdays: [3],
				});
				dayIds.push(day.id);
				for (const exerciseId of exercises) {
					await post("/api/set-groups", {
						routineDayId: day.id,
						exerciseId,
						numSets: 3,
					});
				}
			}
			// Today's workouts follow creation time in seconds; separate the two
			// days so their order doesn't depend on random ids.
			runSqlite(
				`database.run("UPDATE routine_days SET created_at = created_at + 1 WHERE id = ?", [process.argv[2]]);`,
				dayIds[1] ?? "",
			);
			const workout = (name: string, start: string, minutes: number) =>
				post<{ id: string }>("/api/sessions", {
					name,
					startTime: Date.parse(start),
					endTime: Date.parse(start) + minutes * 60_000,
				});
			const push = await workout("Push day", "2026-04-06T17:40:00Z", 52);
			await post("/api/set-groups", {
				sessionId: push.id,
				exerciseId: bench.id,
				numSets: 4,
			});
			for (const [name, start, minutes, exerciseId, numSets] of [
				["Lower body", "2026-04-04T18:00:00Z", 64, squat.id, 5],
				["Pull day", "2026-04-02T17:20:00Z", 44, bench.id, 3],
			] as const) {
				const { id } = await workout(name, start, minutes);
				await post("/api/set-groups", { sessionId: id, exerciseId, numSets });
			}

			const stats: DashboardStats = {
				totalSessions: 24,
				thisWeekSessions: 1,
				currentStreak: 0,
				totalRoutines: 1,
			};
			const weeks: [string, string, number][] = [
				["2026-02-16", "Feb 16", 8200],
				["2026-02-23", "Feb 23", 10500],
				["2026-03-02", "Mar 2", 9300],
				["2026-03-09", "Mar 9", 0],
				["2026-03-16", "Mar 16", 11200],
				["2026-03-23", "Mar 23", 15800],
				["2026-03-30", "Mar 30", 13600],
				["2026-04-06", "Apr 6", 7400],
			];
			const analytics: DashboardAnalytics = {
				weeklyVolume: weeks.map(([weekStart, label, volume]) => ({
					weekStart,
					label,
					volume,
					sessions: volume ? 2 : 0,
					sets: volume ? 14 : 0,
				})),
				muscleGroupDistribution: [
					{ muscleGroupId: "chest", name: "chest", sets: 18, percentage: 45 },
					{
						muscleGroupId: "back",
						name: "upper back",
						sets: 14,
						percentage: 35,
					},
					{
						muscleGroupId: "quads",
						name: "quadriceps",
						sets: 8,
						percentage: 20,
					},
				],
				personalRecords: [
					{
						exerciseId: bench.id,
						exerciseName: "Barbell Bench Press",
						unit: "lb",
						loadType: "external",
						heaviestWeight: {
							value: 190,
							date: "2026-04-06T17:40:00.000Z",
							sessionId: push.id,
						},
						estimated1RM: {
							value: 221.7,
							date: "2026-04-06T17:40:00.000Z",
							sessionId: push.id,
						},
						setVolume: {
							value: 1330,
							date: "2026-04-06T17:40:00.000Z",
							sessionId: push.id,
						},
					},
				],
				sessionPrCounts: { [push.id]: 1 },
				primaryWeightUnit: "lb",
				totalVolume30d: 48000,
			};
			await page.route("**/api/dashboard/stats", (route) =>
				route.fulfill({ json: stats }),
			);
			await page.route("**/api/dashboard/analytics", (route) =>
				route.fulfill({ json: analytics }),
			);

			await page.clock.setFixedTime(now);
			await preferTheme(page, theme);
			await page.goto("/");
			await expect(
				page.getByRole("button", { name: "Start Upper A" }),
			).toBeEnabled();
			await expect(
				page.getByRole("button", { name: /^Push day/ }),
			).toContainText("1 PR");
			await expect(
				page
					.getByRole("region", { name: "Training summary" })
					.getByRole("definition"),
			).toHaveCount(4);
			await expect(
				page.getByRole("region", { name: "Weekly volume" }),
			).toBeVisible();
			await settle(page, theme);
			await capture();
		},
	);
}

test("signed-in launch area on a phone in light", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The phone launch area is a narrow-layout reference.",
	);
	await withDashboardFixture(page, baseURL, "light", async () => {
		// The launch area and the start of Recent workouts, above the fixed tabs.
		await expect(page).toHaveScreenshot("home-dashboard-light.png");
	});
});

test("signed-in launch area with progress alongside on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"Progress beside Recent workouts is a desktop reference.",
	);
	await withDashboardFixture(page, baseURL, "dark", async () => {
		await expect(page).toHaveScreenshot("home-dashboard-dark.png", {
			fullPage: true,
		});
	});
});
