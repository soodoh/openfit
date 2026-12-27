import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { withRoutine } from "@/e2e/utils/api.helper";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/types";

/** Hold every get-session request until `release` runs. */
async function holdAuthSession(page: Page): Promise<() => void> {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	await page.route("**/api/auth/get-session**", async (route) => {
		await held;
		await route.continue();
	});
	return release;
}

/** A finished workout dated far ahead, so it leads Recent workouts despite other fixtures. */
async function createFinishedWorkout(
	page: Page,
	name: string,
): Promise<WorkoutSession> {
	const start = Date.UTC(9000, 0, 1, 8);
	const response = await page.request.post("/api/sessions", {
		data: { name, startTime: start, endTime: start + 45 * 60_000 },
	});
	await e2eExpect(response).toBeOK();
	return response.json();
}

e2eTest.describe("Guest landing", () => {
	e2eTest.use({ storageState: { cookies: [], origins: [] } });

	e2eTest(
		"waits for auth without a flash, then offers Sign in, Browse exercises and the example",
		async ({ page, dashboardPage }) => {
			const release = await holdAuthSession(page);
			await page.goto("/");
			const pending = page.getByRole("status", { name: "Loading OpenFit" });
			await e2eExpect(pending).toBeVisible();
			const main = page.getByRole("main");
			await e2eExpect(main).toHaveCount(0);
			await e2eExpect(dashboardPage.heading).toHaveCount(0);
			await e2eExpect(
				page.getByRole("link", { name: "Browse exercises" }),
			).toHaveCount(0);
			release();

			await e2eExpect(
				main.getByRole("heading", {
					level: 1,
					name: "Your training. Your terms.",
				}),
			).toBeVisible();
			await e2eExpect(pending).toHaveCount(0);
			await e2eExpect(page).toHaveURL("/");
			const example = main.getByRole("figure", {
				name: "Example workout: Upper Body A",
			});
			await e2eExpect(example.getByText("Sample data")).toBeVisible();
			await e2eExpect(example.getByRole("button")).toHaveCount(0);
			await e2eExpect(example.getByRole("textbox")).toHaveCount(0);
			await e2eExpect(page.getByRole("navigation")).toHaveCount(0);

			await main.getByRole("link", { name: "Browse exercises" }).click();
			await e2eExpect(page).toHaveURL("/exercises");
			await e2eExpect(
				page.getByRole("heading", { name: /^exercises$/i }),
			).toBeVisible();
			await page.goBack();
			await main.getByRole("link", { name: "Sign in" }).click();
			await e2eExpect(page).toHaveURL("/signin");
			await e2eExpect(
				page.getByRole("button", { name: "Sign in", exact: true }),
			).toBeVisible();
		},
	);
});

e2eTest.describe("Dashboard", () => {
	// These tests share one account, which can only have one active workout.
	e2eTest.describe.configure({ mode: "default" });

	e2eTest(
		"waits for auth without a guest flash before the dashboard",
		async ({ page, dashboardPage }) => {
			const release = await holdAuthSession(page);
			await page.goto("/");
			await e2eExpect(
				page.getByRole("status", { name: "Loading OpenFit" }),
			).toBeVisible();
			await e2eExpect(page.getByRole("main")).toHaveCount(0);
			await e2eExpect(
				page.getByRole("link", { name: "Browse exercises" }),
			).toHaveCount(0);
			await e2eExpect(
				page.getByRole("button", { name: "Change theme" }),
			).toHaveCount(0);
			release();
			await dashboardPage.waitForDashboardReady();
			await e2eExpect(
				page.getByRole("heading", { name: "Your training. Your terms." }),
			).toHaveCount(0);
		},
	);

	e2eTest(
		"says the session could not be checked, not the guest landing, and recovers on retry",
		async ({ page, dashboardPage }) => {
			let failing = true;
			let held = Promise.resolve();
			await page.route("**/api/auth/get-session**", async (route) => {
				await held;
				await (failing ? route.fulfill({ status: 500 }) : route.continue());
			});
			await page.goto("/");
			const failure = page.getByRole("heading", {
				name: "We couldn’t check your session",
			});
			await e2eExpect(failure).toBeVisible();
			await e2eExpect(
				page.getByRole("heading", { name: "Your training. Your terms." }),
			).toHaveCount(0);
			await e2eExpect(
				page.getByRole("link", { name: "Browse exercises" }),
			).toHaveCount(0);
			await e2eExpect(page.getByRole("navigation")).toHaveCount(0);

			// A retry that fails again leaves focus on the button.
			let release = () => {};
			held = new Promise<void>((resolve) => {
				release = resolve;
			});
			const retry = page.getByRole("button", { name: "Try again" });
			await retry.press("Enter");
			await e2eExpect(
				page.getByRole("button", { name: "Checking…" }),
			).toBeFocused();
			release();
			await e2eExpect(retry).toBeFocused();

			failing = false;
			await retry.press("Enter");
			await dashboardPage.waitForDashboardReady();
			await e2eExpect(failure).toHaveCount(0);
		},
	);

	e2eTest(
		"reads launch, recent workouts, summary, then progress on a phone; progress sits alongside on desktop",
		async ({ page, dashboardPage }) => {
			const name = `Dashboard order ${randomUUID().slice(0, 8)}`;
			const session = await createFinishedWorkout(page, name);
			try {
				await page.setViewportSize({ width: 390, height: 844 });
				await dashboardPage.goto();
				await e2eExpect(
					dashboardPage.recentWorkouts.getByRole("button", {
						name: new RegExp(name),
					}),
				).toBeVisible();
				await e2eExpect(
					dashboardPage.trainingSummary.getByRole("definition"),
				).toHaveCount(4);
				const sections = [
					dashboardPage.launchArea,
					dashboardPage.recentWorkouts,
					dashboardPage.trainingSummary,
					dashboardPage.progress,
				];
				const phone = await Promise.all(
					sections.map((section) => section.boundingBox()),
				);
				for (let index = 1; index < phone.length; index++) {
					const above = phone[index - 1];
					const below = phone[index];
					if (!above || !below) throw new Error("Missing dashboard section");
					e2eExpect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
				}

				await page.setViewportSize({ width: 1280, height: 800 });
				const [launch, recent, progress] = await Promise.all(
					[
						dashboardPage.launchArea,
						dashboardPage.recentWorkouts,
						dashboardPage.progress,
					].map((section) => section.boundingBox()),
				);
				if (!launch || !recent || !progress) {
					throw new Error("Missing dashboard section");
				}
				e2eExpect(recent.y).toBeGreaterThanOrEqual(launch.y + launch.height);
				e2eExpect(progress.x).toBeGreaterThanOrEqual(recent.x + recent.width);
				e2eExpect(progress.y).toBe(recent.y);
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);

	e2eTest(
		"keeps New workout and Browse routines in the launch area",
		async ({ page, dashboardPage }) => {
			await dashboardPage.goto();
			await dashboardPage.clickNewWorkout();
			const form = page.getByRole("dialog", { name: "New Session" });
			await e2eExpect(form).toBeVisible();
			await page.keyboard.press("Escape");
			await e2eExpect(form).toBeHidden();
			await e2eExpect(dashboardPage.newWorkoutButton).toBeFocused();

			await dashboardPage.browseRoutinesLink.click();
			await e2eExpect(page).toHaveURL("/routines");
		},
	);

	e2eTest(
		"starts a scheduled workout, then resumes that same workout without offering another start",
		async ({ page, dashboardPage, isMobile }) => {
			const suffix = randomUUID().slice(0, 8);
			const first = `Scheduled push ${suffix}`;
			const second = `Scheduled pull ${suffix}`;
			await withRoutine(
				page,
				`Dashboard routine ${suffix}`,
				async (routine) => {
					let sessionId: string | undefined;
					try {
						await page.goto("/");
						const weekday = await page.evaluate(() => new Date().getDay());
						const days: RoutineDay[] = [];
						for (const description of [first, second]) {
							const response = await page.request.post("/api/routine-days", {
								data: {
									routineId: routine.id,
									description,
									weekdays: [weekday],
								},
							});
							await e2eExpect(response).toBeOK();
							days.push(await response.json());
						}

						// Entries keep the API's order (creation time, which can tie).
						const scheduled = await page.request.get(
							`/api/dashboard/today-workouts?weekday=${weekday}`,
						);
						const apiOrder = (
							(await scheduled.json()) as { description: string }[]
						)
							.map((day) => day.description)
							.filter((description) => description.endsWith(suffix));
						e2eExpect(apiOrder.toSorted()).toEqual([second, first]);
						await dashboardPage.goto();
						await e2eExpect(
							dashboardPage.launchArea
								.getByRole("listitem")
								.filter({ hasText: suffix }),
						).toHaveText(apiOrder.map((name) => new RegExp(`^${name}`)));
						await dashboardPage.startButton(first).click();
						await e2eExpect(page).toHaveURL("/workout");
						await e2eExpect(
							page.getByRole("heading", { name: first, exact: true }),
						).toBeVisible();
						const current = await page.request.get("/api/sessions/current");
						const active: WorkoutSession = await current.json();
						sessionId = active.id;
						e2eExpect(active.templateId).toBe(days[0]?.id);

						await page.setViewportSize({ width: 1280, height: 800 });
						await dashboardPage.goto();
						await e2eExpect(dashboardPage.inProgress).toContainText(first);
						await e2eExpect(
							dashboardPage.scheduledWorkout(first),
						).toContainText("In progress");
						await e2eExpect(dashboardPage.startButton(first)).toHaveCount(0);
						await e2eExpect(dashboardPage.startButton(second)).toBeDisabled();
						await e2eExpect(
							dashboardPage.launchArea.getByText(
								"Finish the active workout before starting another.",
							),
						).toBeVisible();
						await e2eExpect(dashboardPage.newWorkoutButton).toHaveCount(0);
						const launchResume = dashboardPage.inProgress.getByRole("link", {
							name: "Resume workout",
						});
						await e2eExpect(launchResume).toBeVisible();

						// Phones keep one Resume: the shell's, above the tabs.
						await page.setViewportSize({ width: 390, height: 844 });
						await e2eExpect(launchResume).toBeHidden();
						await e2eExpect(dashboardPage.resumeWorkoutLink).toBeVisible();
						if (isMobile) await dashboardPage.resumeWorkoutLink.tap();
						else await dashboardPage.resumeWorkoutLink.click();
						await e2eExpect(page).toHaveURL("/workout");
						await e2eExpect(
							page.getByRole("heading", { name: first, exact: true }),
						).toBeVisible();
						const resumed = await page.request.get("/api/sessions/current");
						e2eExpect(((await resumed.json()) as WorkoutSession).id).toBe(
							sessionId,
						);
					} finally {
						if (sessionId) {
							await e2eExpect(
								await page.request.delete(`/api/sessions/${sessionId}`),
							).toBeOK();
						}
					}
				},
			);
		},
	);

	e2eTest(
		"shows pending and failed history as such, and recovers inline",
		async ({ page, dashboardPage }) => {
			let release = () => {};
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});
			let fail = true;
			await page.route("**/api/dashboard/recent-sessions", async (route) => {
				await held;
				if (fail) await route.fulfill({ status: 500, json: { error: "Down" } });
				else await route.continue();
			});
			await dashboardPage.goto();
			const recent = dashboardPage.recentWorkouts;
			await e2eExpect(
				recent.getByRole("status", { name: "Loading recent workouts" }),
			).toBeVisible();
			await e2eExpect(dashboardPage.firstWorkoutState).toHaveCount(0);

			release();
			await e2eExpect(
				recent.getByText("Couldn't load recent workouts."),
			).toBeVisible({ timeout: 20_000 });
			await e2eExpect(dashboardPage.firstWorkoutState).toHaveCount(0);

			fail = false;
			await recent.getByRole("button", { name: "Try again" }).click();
			await e2eExpect(
				recent.getByRole("list").or(dashboardPage.firstWorkoutState).first(),
			).toBeVisible();
			await e2eExpect(
				recent.getByText("Couldn't load recent workouts."),
			).toHaveCount(0);
		},
	);

	e2eTest(
		"explains a first workout with New workout still reachable",
		async ({ page, dashboardPage }) => {
			await page.route("**/api/dashboard/recent-sessions", (route) =>
				route.fulfill({ json: [] }),
			);
			await page.route("**/api/dashboard/today-workouts**", (route) =>
				route.fulfill({ json: [] }),
			);
			await page.route("**/api/sessions/current", (route) =>
				route.fulfill({ json: null }),
			);
			await dashboardPage.goto();
			await e2eExpect(
				dashboardPage.launchArea.getByText("Log your first workout"),
			).toBeVisible();
			await e2eExpect(dashboardPage.newWorkoutButton).toBeEnabled();
			await e2eExpect(dashboardPage.firstWorkoutState).toBeVisible();
			await e2eExpect(
				dashboardPage.recentWorkouts.getByText(
					"Finished workouts will appear here.",
				),
			).toBeVisible();
			await e2eExpect(dashboardPage.viewLogsLink).toHaveCount(0);
		},
	);

	e2eTest(
		"opens the shared workout detail from a recent workout and returns focus to it",
		async ({ page, dashboardPage }) => {
			const name = `Dashboard detail ${randomUUID().slice(0, 8)}`;
			const session = await createFinishedWorkout(page, name);
			try {
				await dashboardPage.goto();
				const row = dashboardPage.recentWorkouts.getByRole("button", {
					name: new RegExp(name),
				});
				await e2eExpect(row).toContainText("Jan 1, 9000 · 45 min · 0 sets");
				await row.click();
				const detail = page.getByRole("dialog", { name, exact: true });
				await e2eExpect(detail.getByText("45 min")).toBeVisible();
				await detail.getByRole("button", { name: "Edit workout" }).click();
				await e2eExpect(
					page.getByRole("dialog", { name: "Edit workout" }),
				).toBeVisible();
				await page.keyboard.press("Escape");
				await e2eExpect(
					detail.getByRole("button", { name: "Edit workout" }),
				).toBeFocused();
				await detail.getByRole("button", { name: "Close" }).click();
				await e2eExpect(page.getByRole("dialog")).toHaveCount(0);
				await e2eExpect(row).toBeFocused();

				await dashboardPage.viewLogsLink.click();
				await e2eExpect(page).toHaveURL("/logs");
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);

	e2eTest(
		"offers the four primary destinations on the dashboard",
		async ({ page, dashboardPage }) => {
			await dashboardPage.goto();
			const nav = page.getByRole("navigation", { name: "Primary" });
			await e2eExpect(nav).toBeVisible();
			await e2eExpect(nav.getByRole("link")).toHaveCount(4);
		},
	);

	e2eTest(
		"agrees between dashboard Personal records and exercise history dialog for 150 lb × 4 then 160 lb × 1",
		async ({ page, dashboardPage }) => {
			const suffix = randomUUID().slice(0, 8);
			const exerciseName = `PR Agreement Press ${suffix}`;
			const earlierName = `Volume Day ${suffix}`;
			const laterName = `Heavy Day ${suffix}`;

			const [unitsRes, categoriesRes, musclesRes, profileRes] =
				await Promise.all([
					page.request.get("/api/lookups/units"),
					page.request.get("/api/lookups/categories"),
					page.request.get("/api/lookups/muscle-groups"),
					page.request.get("/api/user-profile"),
				]);
			await e2eExpect(unitsRes).toBeOK();
			await e2eExpect(categoriesRes).toBeOK();
			await e2eExpect(musclesRes).toBeOK();
			await e2eExpect(profileRes).toBeOK();

			const units = (await unitsRes.json()) as {
				repetitionUnits: Array<{ id: string; name: string }>;
				weightUnits: Array<{ id: string; name: string }>;
			};
			const categories = (await categoriesRes.json()) as Array<{
				id: string;
				name: string;
			}>;
			const muscleGroups = (await musclesRes.json()) as Array<{
				id: string;
				name: string;
			}>;
			const profile = (await profileRes.json()) as {
				defaultWeightUnitId: string | null;
			} | null;

			const repsUnit = units.repetitionUnits.find(
				(u) => u.name === "Repetitions",
			);
			const lbUnit = units.weightUnits.find((u) => u.name === "lb");
			const category = categories[0];
			const muscleGroup = muscleGroups[0];
			if (!repsUnit || !lbUnit || !category || !muscleGroup) {
				throw new Error("Missing seeded units, categories, or muscle groups");
			}

			const previousWeightUnitId = profile?.defaultWeightUnitId ?? null;
			const changedWeightUnit =
				profile !== null && previousWeightUnitId !== lbUnit.id;
			if (changedWeightUnit) {
				await e2eExpect(
					await page.request.patch("/api/user-profile", {
						data: { defaultWeightUnitId: lbUnit.id },
					}),
				).toBeOK();
			}

			const exerciseRes = await page.request.post("/api/exercises", {
				data: {
					name: exerciseName,
					level: "beginner",
					categoryId: category.id,
					primaryMuscleIds: [muscleGroup.id],
				},
			});
			await e2eExpect(exerciseRes).toBeOK();
			const exercise = (await exerciseRes.json()) as { id: string };

			const createdSessionIds: string[] = [];
			try {
				const logSession = async (
					name: string,
					startTime: number,
					weight: number,
					reps: number,
				): Promise<WorkoutSession> => {
					const sessionRes = await page.request.post("/api/sessions", {
						data: {
							name,
							startTime,
							endTime: startTime + 45 * 60_000,
						},
					});
					await e2eExpect(sessionRes).toBeOK();
					const session: WorkoutSession = await sessionRes.json();
					createdSessionIds.push(session.id);

					const groupRes = await page.request.post("/api/set-groups", {
						data: {
							sessionId: session.id,
							exerciseId: exercise.id,
							numSets: 1,
						},
					});
					await e2eExpect(groupRes).toBeOK();
					const workout: WorkoutSession = await groupRes.json();
					const set = workout.setGroups[0]?.sets[0];
					if (!set) throw new Error("Missing created set");

					await e2eExpect(
						await page.request.patch(`/api/sets/${set.id}`, {
							data: {
								completed: true,
								reps,
								weight,
								repetitionUnitId: repsUnit.id,
								weightUnitId: lbUnit.id,
							},
						}),
					).toBeOK();
					return session;
				};

				// Earlier session: 150 lb × 4 (Est. 1RM = 170 lb, set volume = 600 lb)
				const earlier = await logSession(
					earlierName,
					Date.UTC(8998, 3, 1, 12),
					150,
					4,
				);
				// Later session: 160 lb × 1 (Heaviest weight = 160 lb, Est. 1RM = 160 lb)
				const later = await logSession(
					laterName,
					Date.UTC(8998, 3, 8, 12),
					160,
					1,
				);

				await dashboardPage.goto();

				// Baseline session does not get a PR badge; later session does.
				const earlierWorkoutRow = dashboardPage.recentWorkouts.getByRole(
					"button",
					{ name: new RegExp(earlierName) },
				);
				const laterWorkoutRow = dashboardPage.recentWorkouts.getByRole(
					"button",
					{ name: new RegExp(laterName) },
				);
				await e2eExpect(laterWorkoutRow).toContainText("1 PR");
				await e2eExpect(earlierWorkoutRow).not.toContainText("PR");

				// Dashboard Personal records card shows each metric with its own holder date and session.
				const records = page.getByRole("region", { name: "Personal records" });
				const exerciseRecord = records.getByRole("button", {
					name: new RegExp(exerciseName),
				});
				await e2eExpect(exerciseRecord).toBeVisible();

				const heaviestRow = exerciseRecord.locator(
					'[data-record-metric="heaviestWeight"]',
				);
				const e1rmRow = exerciseRecord.locator(
					'[data-record-metric="estimated1RM"]',
				);
				const volumeRow = exerciseRecord.locator(
					'[data-record-metric="setVolume"]',
				);
				await e2eExpect(heaviestRow).toHaveAttribute(
					"data-session-id",
					later.id,
				);
				await e2eExpect(heaviestRow).toContainText("160 lb · Apr 8, 8998");
				await e2eExpect(e1rmRow).toHaveAttribute("data-session-id", earlier.id);
				await e2eExpect(e1rmRow).toContainText("170 lb · Apr 1, 8998");
				await e2eExpect(volumeRow).toHaveAttribute(
					"data-session-id",
					earlier.id,
				);
				await e2eExpect(volumeRow).toContainText("600 lb · Apr 1, 8998");

				// Open exercise detail modal -> History tab and verify agreement on the Est. 1RM holder.
				await exerciseRecord.click();
				const dialog = page.getByRole("dialog", { name: exerciseName });
				await e2eExpect(dialog).toBeVisible();
				await dialog.getByRole("tab", { name: "History", exact: true }).click();

				const progression = dialog.getByRole("region", {
					name: "Est. 1RM progression",
				});
				await e2eExpect(progression).toBeVisible();
				await e2eExpect(
					progression.locator(`[data-record="${earlier.id}"]`),
				).toBeVisible();
				await e2eExpect(
					progression.locator(`[data-record="${later.id}"]`),
				).toHaveCount(0);
				await e2eExpect(progression).toContainText(
					"Est. 1RM PR 170 lb · Apr 1, 8998",
				);

				const recentHistory = dialog.getByRole("region", {
					name: "Recent sessions",
				});
				const earlierHistoryItem = recentHistory
					.getByRole("listitem")
					.filter({ hasText: earlierName });
				const laterHistoryItem = recentHistory
					.getByRole("listitem")
					.filter({ hasText: laterName });
				await e2eExpect(earlierHistoryItem).toContainText("Est. 1RM PR");
				await e2eExpect(laterHistoryItem).not.toContainText("Est. 1RM PR");
			} finally {
				for (const sessionId of createdSessionIds) {
					await e2eExpect(
						await page.request.delete(`/api/sessions/${sessionId}`),
					).toBeOK();
				}
				await e2eExpect(
					await page.request.delete(`/api/exercises/${exercise.id}`),
				).toBeOK();
				if (changedWeightUnit) {
					await e2eExpect(
						await page.request.patch("/api/user-profile", {
							data: { defaultWeightUnitId: previousWeightUnitId },
						}),
					).toBeOK();
				}
			}
		},
	);
});
