import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { withRoutine } from "@/e2e/utils/api.helper";
import { textContrast } from "@/e2e/utils/contrast";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/types";

async function createAndVerifySession(
	page: Page,
	dialog: Locator,
	name: string,
	templateId: string | null,
): Promise<void> {
	const submit = dialog.getByRole("button", { name: "Create Session" });
	const [response] = await Promise.all([
		page.waitForResponse(
			(response) =>
				new URL(response.url()).pathname === "/api/sessions" &&
				response.request().method() === "POST",
		),
		submit.click(),
	]);
	e2eExpect(response.status()).toBe(201);
	const session: WorkoutSession = await response.json();
	try {
		e2eExpect(session.templateId).toBe(templateId);
		await e2eExpect(page).toHaveURL("/workout");
		await e2eExpect(
			page.getByRole("heading", { name, exact: true }),
		).toBeVisible();
	} finally {
		await e2eExpect(
			await page.request.delete(`/api/sessions/${session.id}`),
		).toBeOK();
	}
}

/**
 * Fails when a button's icon and text come closer than 8px to its side borders.
 * A nowrap button doesn't grow with its content, so only the layout shows this.
 */
async function expectSidePadding(button: Locator): Promise<void> {
	await e2eExpect
		.poll(() =>
			button.evaluate((element) => {
				const range = document.createRange();
				range.selectNodeContents(element);
				const content = range.getBoundingClientRect();
				const box = element.getBoundingClientRect();
				return Math.min(content.left - box.left, box.right - content.right);
			}),
		)
		.toBeGreaterThanOrEqual(8);
	const box = await button.boundingBox();
	e2eExpect(box?.height).toBeGreaterThanOrEqual(44);
}

/**
 * Create Session E2E tests
 */
e2eTest.describe("Create Session", () => {
	// These tests share an account that can only have one active session.
	e2eTest.describe.configure({ mode: "default" });

	e2eTest(
		"should open new session modal from dashboard",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Click New workout
			await dashboardPage.clickNewWorkout();
			// Modal should be open
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
		},
	);
	e2eTest("should create an empty session", async ({ dashboardPage, page }) => {
		await dashboardPage.goto();
		await dashboardPage.clickNewWorkout();
		const dialog = page.getByRole("dialog", { name: "New Session" });
		const name = "E2E Empty Session";
		await dialog.getByLabel("Session Name").fill(name);
		await createAndVerifySession(page, dialog, name, null);
	});
	// The picker's popover has its own focus loop inside the form's dialog
	e2eTest(
		"moves back through the start time by keyboard",
		async ({ dashboardPage, page }) => {
			await page.clock.setFixedTime(new Date("2026-04-15T08:30:00Z"));
			await dashboardPage.goto();
			await dashboardPage.clickNewWorkout();
			await page
				.getByRole("dialog", { name: "New Session" })
				.getByRole("button", { name: "Apr 15, 8:30 AM" })
				.click();
			const time = page.locator('input[type="time"]');
			const popover = page.getByRole("dialog").filter({ has: time });
			await e2eExpect(time).toBeFocused();

			// The digits typed show which segment has the caret
			await page.keyboard.press("Tab");
			await page.keyboard.press("Shift+Tab");
			await page.keyboard.type("11");
			await e2eExpect(time).toHaveValue("11:30");

			// Typing the hour moved on to the minute
			await page.keyboard.press("Shift+Tab");
			await page.keyboard.press("Shift+Tab");
			await e2eExpect(
				popover.getByRole("button", { name: /April 15th, 2026/ }),
			).toBeFocused();

			await page.keyboard.press("Tab");
			await e2eExpect(time).toBeFocused();
		},
	);
	e2eTest(
		"keeps failed Finish recovery visible in the workout review",
		async ({ page }) => {
			const name = `Finish recovery ${randomUUID()}`;
			const creation = await page.request.post("/api/sessions", {
				data: { name },
			});
			await e2eExpect(creation).toBeOK();
			const session: WorkoutSession = await creation.json();
			const sessionPath = `/api/sessions/${session.id}`;
			let shouldFail = true;
			try {
				await page.route(`**${sessionPath}/finish`, async (route) => {
					if (shouldFail) {
						await route.fulfill({ status: 503, json: { error: "Try later" } });
					} else {
						await route.continue();
					}
				});
				await page.setViewportSize({ width: 320, height: 640 });
				await page.emulateMedia({ reducedMotion: "reduce" });
				await page.goto("/workout");
				await e2eExpect(
					page.getByRole("heading", { name, exact: true }),
				).toBeVisible();
				await page.getByRole("button", { name: "Finish", exact: true }).click();
				const review = page.getByRole("dialog", {
					name: "Finish Workout",
					exact: true,
				});
				const notes = review.getByRole("textbox", { name: "Notes" });
				await notes.fill("Keep these workout notes");
				const finish = review.getByRole("button", {
					name: "Finish Workout",
					exact: true,
				});
				await finish.press("Enter");
				const failure = review
					.getByRole("status")
					.filter({ hasText: "Failed to finish workout." });
				await e2eExpect(failure).toBeInViewport();
				await e2eExpect(finish).toBeFocused();
				await e2eExpect(notes).toHaveValue("Keep these workout notes");
				shouldFail = false;
				await finish.press("Enter");
				await e2eExpect(page).toHaveURL("/logs");
				await e2eExpect(
					page.getByRole("link", { name: "Resume workout" }),
				).toHaveCount(0);
			} finally {
				await e2eExpect(await page.request.delete(sessionPath)).toBeOK();
			}
		},
	);
	e2eTest(
		"reports a failed set type change above set details",
		{ tag: "@webkit" },
		async ({ page }) => {
			const exercises = await page.request.get("/api/exercises?limit=1");
			await e2eExpect(exercises).toBeOK();
			const {
				page: [exercise],
			} = await exercises.json();
			const creation = await page.request.post("/api/sessions", {
				data: { name: `Set type recovery ${randomUUID()}` },
			});
			await e2eExpect(creation).toBeOK();
			const session: WorkoutSession = await creation.json();
			try {
				const added = await page.request.post("/api/set-groups", {
					data: { sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
				});
				await e2eExpect(added).toBeOK();
				let shouldFail = true;
				await page.route("**/api/sets/*", async (route) => {
					if (shouldFail) {
						await route.fulfill({ status: 503, json: { error: "Try later" } });
					} else {
						await route.continue();
					}
				});
				await page.goto("/workout");
				await page.getByRole("button", { name: /^Details for set 1/ }).click();
				const details = page.getByRole("dialog", { name: "Set details" });
				await details.getByRole("button", { name: "1", exact: true }).click();
				const menu = page.getByRole("menu");
				const dropset = menu.getByRole("menuitem", { name: "Dropset" });
				await dropset.click();

				const failure = menu.getByRole("status");
				await e2eExpect(failure).toHaveText(
					"Couldn't change the set type. Try again.",
				);
				await e2eExpect(failure).toBeInViewport();
				// A trial click fails if the dialog or anything else covers the message.
				await failure.click({ trial: true });
				shouldFail = false;
				await dropset.click();
				await e2eExpect(menu).toBeHidden();
				await e2eExpect(
					details.getByRole("button", { name: "D", exact: true }),
				).toBeVisible();
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"keeps a logged set's type and units read-only until it is unlogged",
		{ tag: "@webkit" },
		async ({ page }) => {
			const exercises = await page.request.get("/api/exercises?limit=1");
			await e2eExpect(exercises).toBeOK();
			const {
				page: [exercise],
			} = await exercises.json();
			const creation = await page.request.post("/api/sessions", {
				data: { name: `Logged set ${randomUUID()}` },
			});
			await e2eExpect(creation).toBeOK();
			const session: WorkoutSession = await creation.json();
			try {
				const added = await page.request.post("/api/set-groups", {
					data: { sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
				});
				await e2eExpect(added).toBeOK();
				const workout: WorkoutSession = await added.json();
				const [set] = workout.setGroups[0].sets;
				await page.goto("/workout");
				const details = page.getByRole("dialog", { name: "Set details" });
				const menus = ["1", set.repetitionUnit.name, set.weightUnit.name].map(
					(name) => details.getByRole("button", { name, exact: true }),
				);
				const openDetails = () =>
					page.getByRole("button", { name: /^Details for set 1/ }).click();

				await page.getByRole("button", { name: /^Log set 1/ }).click();
				const logged = page.getByRole("button", {
					name: /^Logged: unmark set 1/,
				});
				await e2eExpect(logged).toBeVisible();
				await openDetails();
				for (const menu of menus) await e2eExpect(menu).toBeDisabled();
				await details.getByRole("button", { name: "Close" }).click();

				await logged.click();
				await e2eExpect(
					page.getByRole("button", { name: /^Log set 1/ }),
				).toBeVisible();
				await openDetails();
				for (const menu of menus) await e2eExpect(menu).toBeEnabled();
				await menus[0].click();
				await page.getByRole("menuitem", { name: "Dropset" }).click();
				await e2eExpect(
					details.getByRole("button", { name: "D", exact: true }),
				).toBeVisible();
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"keeps the set and rest timer button labels inside their borders",
		{ tag: "@webkit" },
		async ({ page }) => {
			const exercises = await page.request.get("/api/exercises?limit=1");
			await e2eExpect(exercises).toBeOK();
			const {
				page: [exercise],
			} = await exercises.json();
			const unitsResponse = await page.request.get("/api/lookups/units");
			await e2eExpect(unitsResponse).toBeOK();
			const { repetitionUnits } = await unitsResponse.json();
			const seconds = repetitionUnits.find(
				(unit: { name: string }) => unit.name === "Seconds",
			);
			const creation = await page.request.post("/api/sessions", {
				data: { name: `Button labels ${randomUUID()}` },
			});
			await e2eExpect(creation).toBeOK();
			const session: WorkoutSession = await creation.json();
			try {
				const added = await page.request.post("/api/set-groups", {
					data: { sessionId: session.id, exerciseId: exercise.id, numSets: 2 },
				});
				await e2eExpect(added).toBeOK();
				const workout: WorkoutSession = await added.json();
				const [first, second] = workout.setGroups[0].sets;
				// Ten minutes or more gives the timer its widest time. The extra minute
				// outlasts the test timeout, so a running timer stays that wide.
				await e2eExpect(
					await page.request.patch(`/api/sets/${first.id}`, {
						data: { restTime: 660 },
					}),
				).toBeOK();
				await e2eExpect(
					await page.request.patch(`/api/sets/${second.id}`, {
						data: { repetitionUnitId: seconds.id },
					}),
				).toBeOK();
				await page.clock.install();
				await page.setViewportSize({ width: 390, height: 844 });
				await page.goto("/workout");

				const bar = page.getByRole("region", { name: "Active workout bar" });
				const rest = bar.getByRole("button", { name: /^Rest/ });
				const finish = bar.getByRole("button", { name: "Finish", exact: true });
				const expectBarToFit = async (name: string, width = 390) => {
					await e2eExpect(rest).toHaveAccessibleName(name);
					await expectSidePadding(rest);
					const bounds = await finish.boundingBox();
					if (!bounds) throw new Error("Finish has no layout box");
					e2eExpect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 12);
				};
				// The workout bar lays out differently from 640px; 844px is the width of a
				// phone in landscape. Ends on the phone width the steps below run at.
				const expectBarToFitAtEachWidth = async (name: string) => {
					for (const width of [640, 844, 1280, 390]) {
						await page.setViewportSize({ width, height: 844 });
						await expectBarToFit(name, width);
					}
				};
				const firstRow = page.getByRole("group", {
					name: `set 1 for ${exercise.name}`,
					exact: true,
				});
				const complete = page.getByRole("button", { name: /^Complete set 2/ });
				await expectBarToFitAtEachWidth("Rest: Ready");
				await expectSidePadding(complete);
				const log = firstRow.getByRole("button", { name: /^Log set 1/ });
				await expectSidePadding(log);

				// The wider completion column must not cut off a weight on a small phone.
				await page.setViewportSize({ width: 320, height: 844 });
				const weight = firstRow.getByRole("textbox", { name: /^Weight/ });
				await weight.fill("102.5");
				e2eExpect(
					await weight.evaluate(
						(input) => input.scrollWidth - input.clientWidth,
					),
				).toBeLessThanOrEqual(0);
				await expectSidePadding(complete);
				await expectBarToFit("Rest: Ready", 320);
				await page.setViewportSize({ width: 390, height: 844 });

				const release = Promise.withResolvers<void>();
				await page.route(`**/api/sets/${first.id}`, async (route) => {
					await release.promise;
					await route.continue();
				});
				try {
					await log.click();
					await expectSidePadding(
						firstRow.getByRole("button", { name: /^Saving… set 1/ }),
					);
				} finally {
					release.resolve();
				}
				await expectSidePadding(
					firstRow.getByRole("button", { name: /^Logged: unmark set 1/ }),
				);
				const timer = page.getByRole("dialog", { name: "Rest timer" });
				await e2eExpect(rest).toHaveAccessibleDescription(/^10:/);
				await expectBarToFitAtEachWidth("Rest: Running");

				await rest.click();
				await timer.getByRole("button", { name: "Pause rest" }).click();
				await page.keyboard.press("Escape");
				await e2eExpect(rest).toHaveAccessibleDescription(/^10:/);
				await expectBarToFitAtEachWidth("Rest: Paused");

				await rest.click();
				await timer.getByRole("button", { name: "Reset" }).click();
				await page.keyboard.press("Escape");
				await e2eExpect(rest).toHaveAccessibleDescription("11:00");
				await expectBarToFitAtEachWidth("Rest: Ready");

				await rest.click();
				await timer.getByRole("button", { name: "Skip rest" }).click();
				await expectBarToFitAtEachWidth("Rest: Skipped");

				await rest.click();
				await timer.getByRole("button", { name: "Start rest" }).click();
				await page.keyboard.press("Escape");
				await e2eExpect(timer).toBeHidden();
				await page.clock.fastForward("11:00");
				await expectBarToFitAtEachWidth("Rest done");
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"resumes logged progress and keeps workout controls reachable with a notification",
		async ({ dashboardPage, page, hasTouch }) => {
			const exercises = await page.request.get("/api/exercises?limit=1");
			await e2eExpect(exercises).toBeOK();
			const {
				page: [exercise],
			} = await exercises.json();
			e2eExpect(exercise?.id).toBeTruthy();
			const unitsResponse = await page.request.get("/api/lookups/units");
			await e2eExpect(unitsResponse).toBeOK();
			const { repetitionUnits } = await unitsResponse.json();
			const seconds = repetitionUnits.find(
				(unit: { name: string }) => unit.name === "Seconds",
			);
			e2eExpect(seconds?.id).toBeTruthy();
			const name = "Tempo workout journey";
			await page.emulateMedia({
				colorScheme: "light",
				reducedMotion: "reduce",
			});
			await page.setViewportSize({ width: 320, height: 700 });
			await dashboardPage.goto();
			await dashboardPage.clickNewWorkout();
			const setup = page.getByRole("dialog", { name: "New Session" });
			await setup.getByLabel("Session Name").fill(name);
			const [sessionResponse] = await Promise.all([
				page.waitForResponse(
					(response) =>
						new URL(response.url()).pathname === "/api/sessions" &&
						response.request().method() === "POST",
				),
				setup.getByRole("button", { name: "Create Session" }).click(),
			]);
			e2eExpect(sessionResponse.status()).toBe(201);
			const session: WorkoutSession = await sessionResponse.json();
			const sessionPath = `/api/sessions/${session.id}`;
			try {
				await e2eExpect(page).toHaveURL("/workout");
				const added = await page.request.post("/api/set-groups", {
					data: { sessionId: session.id, exerciseId: exercise.id, numSets: 2 },
				});
				await e2eExpect(added).toBeOK();
				const workout: WorkoutSession = await added.json();
				const [first, second] = workout.setGroups[0].sets;
				const firstPath = `/api/sets/${first.id}`;
				await e2eExpect(
					await page.request.patch(firstPath, { data: { restTime: 90 } }),
				).toBeOK();
				await e2eExpect(
					await page.request.patch(`/api/sets/${second.id}`, {
						data: { reps: 1, repetitionUnitId: seconds.id },
					}),
				).toBeOK();
				await page.goto("/workout");
				const bar = page.getByRole("region", { name: "Active workout bar" });
				const nav = page.getByRole("navigation", { name: "Primary" });
				await e2eExpect(nav).toBeHidden();
				const firstRow = page.getByRole("group", {
					name: `set 1 for ${exercise.name}`,
					exact: true,
				});
				const lastRow = page.getByRole("group", {
					name: `set 2 for ${exercise.name}`,
					exact: true,
				});
				const log = firstRow.getByRole("button", { name: /^Log set 1/ });
				const weight = firstRow.getByRole("textbox", { name: /^Weight/ });
				await e2eExpect(
					firstRow.getByText("Next", { exact: true }),
				).toBeVisible();
				await weight.fill("");
				await log.click();
				await e2eExpect(firstRow.getByRole("status")).toHaveText(
					/Enter a valid weight/,
				);
				await e2eExpect(
					bar.getByRole("button", { name: /^Rest: Ready/ }),
				).toBeVisible();
				await weight.fill("0");
				await firstRow.getByRole("textbox", { name: /^Reps/ }).fill("0");
				let completionAttempts = 0;
				const release = Promise.withResolvers<void>();
				await page.route(`**${firstPath}`, async (route) => {
					if (
						route.request().method() === "PATCH" &&
						route.request().postDataJSON().completed === true
					) {
						completionAttempts++;
						if (completionAttempts === 1) {
							await release.promise;
							return route.fulfill({
								status: 503,
								json: { error: "Try later" },
							});
						}
					}
					return route.continue();
				});
				try {
					await log.press("Enter");
					const saving = firstRow.getByRole("button", {
						name: /^Saving… set 1/,
					});
					await e2eExpect(saving).toBeDisabled();
					await e2eExpect.poll(() => completionAttempts).toBe(1);
					await saving.press("Enter");
				} finally {
					release.resolve();
				}
				await e2eExpect(firstRow.getByRole("status")).toHaveText(
					/Try logging it again/,
				);
				e2eExpect(completionAttempts).toBe(1);
				await e2eExpect(weight).toHaveValue("0");
				await e2eExpect(
					bar.getByRole("button", { name: /^Rest: Ready/ }),
				).toBeVisible();
				const scrollBefore = await page.evaluate(() => window.scrollY);
				await log.press("Enter");
				const logged = firstRow.getByRole("button", {
					name: /^Logged: unmark set 1/,
					pressed: true,
				});
				await e2eExpect(logged).toBeFocused();
				e2eExpect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
				await e2eExpect(weight).toHaveAttribute("readonly", "");
				await e2eExpect(
					lastRow.getByText("Next", { exact: true }),
				).toBeVisible();
				await e2eExpect(
					bar.getByRole("button", { name: /^Rest: Running/ }),
				).toBeVisible();
				await e2eExpect(page.getByRole("dialog")).toHaveCount(0);

				await page.getByRole("link", { name: "Back to Dashboard" }).click();
				await e2eExpect(page).toHaveURL("/");
				await nav.getByRole("link", { name: "Exercises" }).click();
				await e2eExpect(page).toHaveURL("/exercises");
				await page.reload();
				const resume = page.getByRole("link", { name: "Resume workout" });
				await e2eExpect(resume).toBeInViewport();
				const box = await resume.boundingBox();
				if (!box) throw new Error("Resume workout link has no layout box");
				e2eExpect(box.height).toBeGreaterThanOrEqual(44);
				e2eExpect(box.width).toBeGreaterThanOrEqual(44);
				e2eExpect(box.x).toBeGreaterThanOrEqual(0);
				e2eExpect(box.x + box.width).toBeLessThanOrEqual(320);
				await resume.click();
				await e2eExpect(
					page.getByRole("heading", { name, exact: true }),
				).toBeVisible();
				await e2eExpect(
					page.getByRole("link", { name: "Back to Exercises" }),
				).toBeVisible();
				await e2eExpect(resume).toHaveCount(0);
				await e2eExpect(
					bar.getByRole("button", { name: "Rest: Running" }),
				).toBeVisible();
				await page.getByRole("link", { name: "Back to Exercises" }).click();
				await e2eExpect(page).toHaveURL("/exercises");
				await resume.click();
				await e2eExpect(bar.getByText("1/2", { exact: true })).toHaveCSS(
					"font-variant-numeric",
					"lining-nums tabular-nums",
				);
				await e2eExpect(logged).toBeVisible();
				const current = await page.request.get("/api/sessions/current");
				await e2eExpect(current).toBeOK();
				e2eExpect(await current.json()).toMatchObject({ id: session.id });

				const exerciseCard = page.getByRole("article", {
					name: exercise.name,
					exact: true,
				});
				const tools = exerciseCard.getByRole("button", {
					name: `Tools for ${exercise.name}`,
				});
				await tools.press("Enter");
				await page
					.getByRole("menuitem", { name: "Bulk edit sets" })
					.press("Enter");
				const bulk = page.getByRole("dialog", { name: "Bulk Update Sets" });
				await e2eExpect(
					bulk.getByText(/2 sets, including logged sets/),
				).toBeVisible();
				await bulk
					.getByRole("textbox", { name: "Weight", exact: true })
					.fill("5");
				await bulk.getByRole("button", { name: "Update", exact: true }).click();
				await e2eExpect(bulk).toBeHidden();
				await e2eExpect(tools).toBeFocused();
				await e2eExpect(weight).toHaveValue("5");
				await e2eExpect(
					firstRow.getByRole("textbox", { name: /^Reps/ }),
				).toHaveValue("0");
				await e2eExpect(
					lastRow.getByRole("textbox", { name: "Time (seconds)" }),
				).toHaveValue("1");
				const plates = exerciseCard.getByRole("button", {
					name: "Plate calculator",
				});
				if (hasTouch) await plates.tap();
				else await plates.press("Enter");
				const calculator = page.getByRole("dialog", {
					name: "Plate calculator",
				});
				const target = calculator.getByRole("textbox", {
					name: "Target weight",
				});
				await e2eExpect(target).toHaveValue("5");
				await target.fill("10");
				await e2eExpect(
					calculator.getByText(/below the .* bar weight/),
				).toBeVisible();
				await page.keyboard.press("Escape");
				await e2eExpect(plates).toBeFocused();
				await e2eExpect(weight).toHaveValue("5");

				const reorder = page.getByRole("switch", { name: "Reorder exercises" });
				await reorder.press("Space");
				await firstRow
					.getByRole("button", { name: /^Move set 1 .* down$/ })
					.press("Enter");
				await e2eExpect(
					exerciseCard.getByText(/Set moved to position 2 of 2/),
				).toBeAttached();
				await e2eExpect(
					lastRow.getByRole("button", { name: /^Move set 2 .* down$/ }),
				).toBeFocused();
				await lastRow
					.getByRole("button", { name: /^Move set 2 .* up$/ })
					.press("Enter");
				await e2eExpect(
					exerciseCard.getByText(/Set moved to position 1 of 2/),
				).toBeAttached();
				await reorder.press("Space");
				await logged.press("Enter");
				await e2eExpect(weight).toBeEditable();
				await log.press("Enter");
				await e2eExpect(logged).toBeVisible();

				await lastRow.getByRole("button", { name: "Start set timer" }).click();
				await e2eExpect(lastRow.getByText("Set timer: 0:00")).toBeVisible();
				await e2eExpect(
					lastRow.getByRole("button", {
						name: /^Complete set 2/,
						pressed: false,
					}),
				).toBeVisible();
				await e2eExpect(
					bar.getByRole("button", { name: /^Rest: Running/ }),
				).toBeVisible();
				const details = lastRow.getByRole("button", {
					name: /^Details for set 2/,
				});
				await details.scrollIntoViewIfNeeded();
				await e2eExpect(details).toBeInViewport();
				await details.click();
				const settings = page.getByRole("dialog", { name: "Set details" });
				const verifyRestAndUnitTargets = async () => {
					for (const control of [
						settings.getByRole("textbox", { name: "Rest time" }),
						settings.getByRole("button", { name: "Seconds", exact: true }),
						settings.getByRole("button", {
							name: second.weightUnit?.name ?? "lbs",
							exact: true,
						}),
					]) {
						const bounds = await control.boundingBox();
						if (!bounds)
							throw new Error("A Set details control has no layout box");
						e2eExpect(
							Math.min(bounds.height, bounds.width),
						).toBeGreaterThanOrEqual(44);
					}
				};
				await verifyRestAndUnitTargets();
				if (hasTouch) {
					await page.setViewportSize({ width: 1280, height: 800 });
					await verifyRestAndUnitTargets();
					await page.setViewportSize({ width: 320, height: 700 });
				}
				const restDraft = settings.getByRole("textbox", { name: "Rest time" });
				await restDraft.fill("0:30");
				await page.keyboard.press("Escape");
				await e2eExpect(restDraft).toHaveValue("0:30");
				await page.mouse.click(1, 1);
				await e2eExpect(restDraft).toHaveValue("0:30");
				await settings.getByRole("button", { name: "Cancel edits" }).click();
				await e2eExpect(details).toBeFocused();
				await details.click();
				await e2eExpect(restDraft).toHaveValue("");
				const rpe = settings.getByRole("button", {
					name: "Set RPE",
					exact: true,
				});
				await e2eExpect(rpe).toBeVisible();
				e2eExpect(await textContrast(rpe)).toBeGreaterThanOrEqual(4.5);
				await settings
					.getByRole("button", { name: "Delete set", exact: true })
					.click();
				const notification = page
					.getByRole("region", { name: "Notifications" })
					.getByText("Set deleted");
				await e2eExpect(notification).toBeVisible();
				await page.evaluate(() =>
					window.scrollTo(0, document.documentElement.scrollHeight),
				);
				const finish = bar.getByRole("button", { name: "Finish", exact: true });
				await e2eExpect(finish).toBeInViewport();
				// Check the hit target without allowing retries to wait out the notification.
				e2eExpect(
					await finish.evaluate((button) => {
						const rect = button.getBoundingClientRect();
						return button.contains(
							document.elementFromPoint(
								rect.x + rect.width / 2,
								rect.y + rect.height / 2,
							),
						);
					}),
				).toBe(true);
				await finish.click();
				const review = page.getByRole("dialog", {
					name: "Finish Workout",
					exact: true,
				});
				await e2eExpect(review).toBeVisible();
				await e2eExpect(review).toHaveCSS("animation-name", "none");
				await review.getByRole("button", { name: "Keep logging" }).click();
				await e2eExpect(finish).toBeFocused();
				await finish.click();
				await review
					.getByRole("button", { name: "Finish Workout", exact: true })
					.click();
				await e2eExpect(page).toHaveURL("/logs");
			} finally {
				await e2eExpect(await page.request.delete(sessionPath)).toBeOK();
			}
		},
	);
	e2eTest(
		"returns to Logs after creation and can log with rest from the active detail",
		async ({ page }) => {
			const name = "Logs-origin workout";
			await page.goto("/logs");
			await page
				.getByRole("button", { name: "New Session", exact: true })
				.click();
			const create = page.getByRole("dialog", { name: "New Session" });
			await create.getByLabel("Session Name").fill(name);
			const [response] = await Promise.all([
				page.waitForResponse(
					(result) =>
						new URL(result.url()).pathname === "/api/sessions" &&
						result.request().method() === "POST",
				),
				create.getByRole("button", { name: "Create Session" }).click(),
			]);
			e2eExpect(response.status()).toBe(201);
			const session: WorkoutSession = await response.json();
			try {
				const exercisesResponse = await page.request.get(
					"/api/exercises?limit=1",
				);
				await e2eExpect(exercisesResponse).toBeOK();
				const {
					page: [exercise],
				} = await exercisesResponse.json();
				const added = await page.request.post("/api/set-groups", {
					data: { sessionId: session.id, exerciseId: exercise.id, numSets: 1 },
				});
				await e2eExpect(added).toBeOK();
				const workout: WorkoutSession = await added.json();
				const [set] = workout.setGroups[0].sets;
				await e2eExpect(
					await page.request.patch(`/api/sets/${set.id}`, {
						data: { restTime: 90 },
					}),
				).toBeOK();
				// The app opened the workout from its own response, so it doesn't know yet
				// about the set these requests added.
				await page.reload();
				await page
					.getByRole("link", { name: "Back to Logs", exact: true })
					.click();
				await e2eExpect(page).toHaveURL("/logs");
				await page.getByRole("button", { name: "List", exact: true }).click();
				await page.getByRole("button", { name: new RegExp(name) }).click();
				const detail = page.getByRole("dialog", { name, exact: true });
				await detail.getByRole("button", { name: /^Log set 1/ }).click();
				await e2eExpect(
					detail.getByRole("button", { name: "Rest: Running" }),
				).toBeVisible();
				await detail.getByRole("link", { name: "Continue Workout" }).click();
				await e2eExpect(
					page
						.getByRole("region", { name: "Active workout bar" })
						.getByRole("button", { name: "Rest: Running" }),
				).toBeVisible();
			} finally {
				await e2eExpect(
					await page.request.delete(`/api/sessions/${session.id}`),
				).toBeOK();
			}
		},
	);
	e2eTest(
		"should create session from routine template",
		async ({ dashboardPage, page }) => {
			const templateName = `E2E Template ${randomUUID()}`;
			await withRoutine(page, "E2E Session Routine", async (routine) => {
				const dayResponse = await page.request.post("/api/routine-days", {
					data: { routineId: routine.id, description: templateName },
				});
				await e2eExpect(dayResponse).toBeOK();
				const day: RoutineDay = await dayResponse.json();

				await dashboardPage.goto();
				await dashboardPage.clickNewWorkout();
				const dialog = page.getByRole("dialog", { name: "New Session" });
				await e2eExpect(
					dialog.getByRole("button", { name: "Create Session" }),
				).toBeEnabled({ timeout: 5_000 });
				await dialog
					.getByRole("combobox", { name: "Start from a Routine" })
					.click();
				await page.getByPlaceholder("Search workouts...").fill(templateName);
				await page
					.getByRole("option", { name: new RegExp(templateName) })
					.click({ timeout: 5_000 });
				await e2eExpect(dialog.getByLabel("Session Name")).toHaveValue(
					templateName,
				);
				await createAndVerifySession(page, dialog, templateName, day.id);
			});
		},
	);
	e2eTest(
		"should close new session modal on cancel",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Open modal
			await dashboardPage.clickNewWorkout();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
			// Close with escape
			await page.keyboard.press("Escape");
			// Modal should be closed
			await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
		},
	);
	e2eTest(
		"should close modal by clicking close button",
		async ({ dashboardPage, page }) => {
			await dashboardPage.goto();
			await dashboardPage.waitForConvexData();
			// Open modal
			await dashboardPage.clickNewWorkout();
			await e2eExpect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
			// Find and click close button
			const closeButton = page.getByRole("button", { name: /close|cancel|x/i });
			await ((await closeButton.isVisible({ timeout: 2000 }).catch(() => false))
				? closeButton.click()
				: page.keyboard.press("Escape"));
			await e2eExpect(page.getByRole("dialog")).toBeHidden({ timeout: 5000 });
		},
	);
});
