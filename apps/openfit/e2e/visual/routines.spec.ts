import { expect, type Locator, type Page, test } from "@playwright/test";
import { waitForAnimations } from "@/e2e/utils/wait.helper";
import {
	preferTheme,
	settle,
	type Theme,
	withVisualUser,
} from "@/e2e/visual/visual-fixture";
import type { RoutineDayDetail } from "@/lib/contracts/routine-day";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

const now = new Date("2026-04-08T12:00:00Z");

/**
 * Each case registers its own user with one routine and removes it, with its lookups,
 * then opens the Lower body day in the builder.
 */
async function withRoutineBuilder(
	page: Page,
	baseURL: string | undefined,
	theme: Theme,
	capture: (builder: Locator) => Promise<void>,
): Promise<void> {
	await withVisualUser(
		page,
		baseURL,
		{ prefix: "routines", theme },
		async ({ post, lookup }) => {
			const categoryId = await lookup("categories", "Strength");
			const muscleId = await lookup("muscleGroups", "Quadriceps");
			const reps = await lookup("repetitionUnits", REPETITION_UNIT.repetitions);
			const lb = await lookup("weightUnits", WEIGHT_UNIT.lb);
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
				description:
					"A four-day rotation for simple, repeatable strength work.",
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
				const { setGroups } = await post<RoutineDayDetail>("/api/set-groups", {
					routineDayId: lower.id,
					exerciseId,
					type,
					numSets: loads.length,
				});
				const created = setGroups[setGroups.length - 1];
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
			await preferTheme(page, theme);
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
			await builder
				.getByRole("button", { name: /^Barbell Back Squat/ })
				.click();
			await expect(
				builder.getByRole("button", {
					name: "Move set 3 in Barbell Back Squat",
				}),
			).toBeVisible();
			await settle(page, theme);
			await capture(builder);
		},
	);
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
		await waitForAnimations(builder);
		await lastSet.evaluate((grip) => grip.scrollIntoView({ block: "center" }));
		await expect(lastSet).toBeInViewport({ ratio: 1 });
		await expect(page).toHaveScreenshot("routines-split-workspace-dark.png");
	});
});
