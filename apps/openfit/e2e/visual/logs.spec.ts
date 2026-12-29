import { expect, type Page, test } from "@playwright/test";
import {
	preferTheme,
	settle,
	type Theme,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";
import type { WorkoutSession } from "@/lib/types";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

const now = new Date("2026-04-08T12:00:00Z");

/** Each case registers its own user and removes it, with its workouts and lookups. */
async function withLogsFixture(
	page: Page,
	baseURL: string | undefined,
	theme: Theme,
	capture: () => Promise<void>,
): Promise<void> {
	await withVisualUser(
		page,
		baseURL,
		{ prefix: "logs", theme },
		async ({ post, lookup }) => {
			const workout = (
				name: string,
				start: string,
				minutes: number,
				extra: Record<string, unknown> = {},
			) =>
				post<{ id: string }>("/api/sessions", {
					name,
					startTime: Date.parse(start),
					endTime: Date.parse(start) + minutes * 60_000,
					...extra,
				});
			const categoryId = await lookup("categories", "Strength");
			const muscleId = await lookup("muscleGroups", "Chest");
			const reps = await lookup("repetitionUnits", REPETITION_UNIT.repetitions);
			const lb = await lookup("weightUnits", WEIGHT_UNIT.lb);
			const bench = await post<{ id: string }>("/api/exercises", {
				name: "Barbell Bench Press",
				level: "beginner",
				categoryId,
				primaryMuscleIds: [muscleId],
			});

			await workout("Lower body", "2026-04-02T18:00:00Z", 68, {
				impression: 5,
			});
			await workout("Pull day", "2026-04-06T17:40:00Z", 44, { impression: 4 });
			const push = await workout("Push day", "2026-04-08T07:00:00Z", 46, {
				impression: 4,
				notes: "Bench felt steady. Keep the same first working set next time.",
				bodyWeight: 180.5,
				bodyWeightUnit: "lb",
			});
			await workout("Lunch mobility", "2026-04-08T12:15:00Z", 17);
			await workout("Lower body", "2026-04-08T17:10:00Z", 64, {
				impression: 5,
			});
			await workout("Recovery walk", "2026-04-08T19:30:00Z", 15, {
				impression: 3,
				notes: "Easy pace after lower body. Calves felt tight.",
			});
			await workout("Push day", "2026-03-31T17:20:00Z", 47, { impression: 5 });
			const {
				setGroups: [group],
			} = await post<WorkoutSession>("/api/set-groups", {
				sessionId: push.id,
				exerciseId: bench.id,
				numSets: 2,
			});
			for (const [index, set] of group.sets.entries()) {
				await expect(
					await page.request.patch(`/api/sets/${set.id}`, {
						data: {
							completed: true,
							reps: 8 - index * 2,
							weight: 135 + index * 10,
							repetitionUnitId: reps,
							weightUnitId: lb,
						},
					}),
				).toBeOK();
			}

			await page.clock.setFixedTime(now);
			await preferTheme(page, theme);
			await page.goto("/logs");
			await expect(
				page
					.getByRole("region", { name: "Wednesday, April 8" })
					.getByText("4 workouts"),
			).toBeVisible();
			await settle(page, theme);
			await capture();
		},
	);
}
test("busy day on a phone in light", async ({ page, baseURL }, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-phone-390",
		"The busy day is a narrow-layout reference.",
	);
	await withLogsFixture(page, baseURL, "light", async () => {
		await expect(
			page.getByRole("button", { name: "Wednesday, April 8, 4 workouts" }),
		).toHaveAttribute("aria-pressed", "true");
		// Scroll as a phone user would, so the fixed tabs sit below the last workout.
		await page.evaluate(() =>
			window.scrollTo(0, document.documentElement.scrollHeight),
		);
		await expect(
			page.getByRole("button", { name: /^Recovery walk/ }),
		).toBeInViewport();
		await expect(page).toHaveScreenshot("logs-busy-day-light.png");
	});
});

test("workout detail and edit on desktop in dark", async ({
	page,
	baseURL,
}, testInfo) => {
	test.skip(
		testInfo.project.name !== "chromium-desktop-1280",
		"Detail and edit are desktop dialog references.",
	);
	await withLogsFixture(page, baseURL, "dark", async () => {
		await page
			.getByRole("region", { name: "Wednesday, April 8" })
			.getByRole("button", { name: /^Push day/ })
			.click();
		const detail = page.getByRole("dialog", { name: "Push day" });
		await expect(detail.getByText("Barbell Bench Press")).toBeVisible();
		await expect.soft(page).toHaveScreenshot("logs-detail-dark.png");

		await detail.getByRole("button", { name: "Edit workout" }).click();
		const form = page.getByRole("dialog", { name: "Edit workout" });
		await expect(
			form.getByRole("textbox", { name: "Workout name" }),
		).toBeFocused();
		await expect.soft(page).toHaveScreenshot("logs-edit-dark.png");
	});
});
