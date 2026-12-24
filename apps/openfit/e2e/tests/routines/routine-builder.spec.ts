import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import { waitForAnimations } from "@/e2e/utils/wait.helper";
import type { Routine } from "@/lib/contracts/routine";
import type { RoutineDay, RoutineDayDetail } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/types";

type Exercise = { id: string; name: string };
type Fixture = {
	name: string;
	routineId: string;
	upper: RoutineDay;
	lower: RoutineDay;
	exercises: Exercise[];
};

async function post<T>(
	page: Page,
	path: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await page.request.post(path, { data });
	await e2eExpect(response).toBeOK();
	return response.json();
}

/** Two named days; the lower day has three exercise groups with three sets each. */
async function createRoutine(page: Page): Promise<Fixture> {
	const name = `Strength foundations ${randomUUID().slice(0, 8)}`;
	const routine = await post<Routine>(page, "/api/routines", {
		name,
		description: "Simple, repeatable strength work.",
	});
	const upper = await post<RoutineDay>(page, "/api/routine-days", {
		routineId: routine.id,
		description: "Upper body",
		weekdays: [1, 4],
	});
	const lower = await post<RoutineDay>(page, "/api/routine-days", {
		routineId: routine.id,
		description: "Lower body",
	});
	const response = await page.request.get("/api/exercises?limit=3");
	await e2eExpect(response).toBeOK();
	const { page: exercises }: { page: Exercise[] } = await response.json();
	e2eExpect(exercises).toHaveLength(3);
	for (const exercise of exercises) {
		await post(page, "/api/set-groups", {
			routineDayId: lower.id,
			exerciseId: exercise.id,
			numSets: 3,
		});
	}
	return { name, routineId: routine.id, upper, lower, exercises };
}

async function dayOrder(page: Page, dayId: string) {
	const response = await page.request.get(`/api/routine-days/${dayId}`);
	await e2eExpect(response).toBeOK();
	const day: RoutineDayDetail = await response.json();
	return day.setGroups.map((group) => ({
		name: group.sets[0]?.exercise?.name,
		sets: group.sets.map((set) => set.id),
	}));
}

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The expandable header of an exercise group, named by its exercise. */
const groupToggle = (scope: Locator, name: string) =>
	scope.getByRole("button", { name: new RegExp(`^${escapeRegExp(name)}`) });

function waitForReorder(
	page: Page,
	path: "/api/set-groups/reorder" | "/api/sets/reorder",
) {
	return page.waitForResponse(
		(response) =>
			new URL(response.url()).pathname === path &&
			response.request().method() !== "GET",
	);
}

e2eTest.describe("Routine builder", () => {
	e2eTest.beforeEach(async ({ page, baseURL }) => {
		// Each test signs in as its own lifter, so starting a workout can't collide with the
		// shared behavioral account's current workout in parallel projects.
		await registerFreshUser(page, baseURL, "routines", "Routine Tester");
	});

	e2eTest(
		"starts exactly the chosen named day and guards Start during the workout",
		async ({ page, routinesPage }) => {
			const fixture = await createRoutine(page);
			let sessionId: string | undefined;
			try {
				await routinesPage.goto();
				const panel = routinesPage.panel(fixture.name);
				await e2eExpect(panel.getByText("Mon · Thu")).toBeVisible();
				await e2eExpect(panel.getByText("Unscheduled")).toBeVisible();

				const created = page.waitForResponse(
					(response) =>
						new URL(response.url()).pathname === "/api/sessions" &&
						response.request().method() === "POST",
				);
				await routinesPage.startButton("Lower body").click();
				const session: WorkoutSession = await (await created).json();
				sessionId = session.id;
				e2eExpect(session.templateId).toBe(fixture.lower.id);
				await e2eExpect(page).toHaveURL("/workout");
				await e2eExpect(
					page.getByRole("heading", { name: "Lower body", exact: true }),
				).toBeVisible();

				await routinesPage.goto();
				for (const day of ["Upper body", "Lower body"]) {
					const start = routinesPage.startButton(day);
					await e2eExpect(start).toBeDisabled();
					await e2eExpect(start).toHaveAccessibleDescription(
						"A workout is in progress. Finish it or resume it before starting another day.",
					);
				}
				await e2eExpect(
					page.getByRole("link", { name: "Resume workout" }),
				).toHaveCount(1);

				const builder = await routinesPage.openBuilder(fixture.name);
				await builder
					.getByRole("navigation", { name: "Workout days" })
					.getByRole("button", { name: /Lower body/ })
					.click();
				await e2eExpect(
					builder.getByRole("textbox", { name: "Day name" }),
				).toHaveValue("Lower body");
				await e2eExpect(
					builder.getByRole("button", { name: /^Start/ }),
				).toHaveCount(0);
			} finally {
				if (sessionId) {
					await e2eExpect(
						await page.request.delete(`/api/sessions/${sessionId}`),
					).toBeOK();
				}
			}
		},
	);

	e2eTest(
		"edits names, description and schedule inline and keeps them after reload",
		async ({ page, routinesPage }) => {
			await page.setViewportSize({ width: 1280, height: 800 });
			const fixture = await createRoutine(page);
			await routinesPage.goto();
			const original = await routinesPage.openBuilder(fixture.name);
			const renamed = `${fixture.name} block`;
			const saved = (path: string) =>
				page.waitForResponse(
					(response) =>
						new URL(response.url()).pathname === path &&
						response.request().method() === "PATCH",
				);

			const name = original.getByRole("textbox", { name: "Routine name" });
			await name.fill(renamed);
			let patch = saved(`/api/routines/${fixture.routineId}`);
			await name.press("Enter");
			e2eExpect((await patch).ok()).toBe(true);
			// The builder is named after the routine it edits.
			const builder = routinesPage.builder(renamed);
			await e2eExpect(builder).toBeVisible();

			const description = builder.getByRole("textbox", {
				name: "Routine description",
			});
			await description.fill("Draft I will discard");
			await description.press("Escape");
			await e2eExpect(description).toHaveValue(
				"Simple, repeatable strength work.",
			);
			await e2eExpect(builder).toBeVisible();
			await description.fill("Heavy compound lifts");
			patch = saved(`/api/routines/${fixture.routineId}`);
			await description.press("ControlOrMeta+Enter");
			e2eExpect((await patch).ok()).toBe(true);

			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();
			const dayName = builder.getByRole("textbox", { name: "Day name" });
			await dayName.fill("Lower body · Squat focus");
			patch = saved(`/api/routine-days/${fixture.lower.id}`);
			// Leave the field the way a phone user would: press outside it.
			await builder.getByText("(optional)", { exact: true }).click();
			e2eExpect((await patch).ok()).toBe(true);
			patch = saved(`/api/routine-days/${fixture.lower.id}`);
			await builder.getByRole("button", { name: "Wednesday" }).click();
			e2eExpect((await patch).ok()).toBe(true);
			await e2eExpect(
				builder
					.getByRole("navigation", { name: "Workout days" })
					.getByRole("button", { name: /Lower body · Squat focus\s*Wed/ }),
			).toBeVisible();

			await builder.getByRole("button", { name: "Close", exact: true }).click();
			await e2eExpect(builder).toBeHidden();
			await e2eExpect(
				routinesPage.panel(renamed).getByRole("button", {
					name: `Build routine: ${renamed}`,
				}),
			).toBeFocused();

			await page.reload();
			const panel = routinesPage.panel(renamed);
			await e2eExpect(panel.getByText("Heavy compound lifts")).toBeVisible();
			await e2eExpect(
				panel.getByRole("listitem").filter({ hasText: "Squat focus" }),
			).toContainText("Wed");
		},
	);

	e2eTest(
		"offers a renamed day under its new name when starting from a routine",
		async ({ page, routinesPage, dashboardPage }) => {
			await page.setViewportSize({ width: 1280, height: 800 });
			const fixture = await createRoutine(page);
			const nav = page.getByRole("navigation", { name: "Primary" });
			const picker = page.getByRole("dialog", { name: "New Session" });
			const openPicker = async () => {
				await dashboardPage.clickNewWorkout();
				await picker.getByRole("combobox").click();
			};
			const closePicker = async () => {
				// The first press closes the list, the second the dialog.
				await page.keyboard.press("Escape");
				await page.keyboard.press("Escape");
				await e2eExpect(picker).toBeHidden();
			};
			await dashboardPage.goto();
			await openPicker();
			await e2eExpect(
				page.getByRole("option", { name: /Lower body/ }),
			).toBeVisible();
			await closePicker();

			// Only in-app navigation from here, so the picker's cached names stay.
			await nav.getByRole("link", { name: "Routines", exact: true }).click();
			const builder = await routinesPage.openBuilder(fixture.name);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();
			const dayName = builder.getByRole("textbox", { name: "Day name" });
			await dayName.fill("Posterior chain");
			await dayName.press("Enter");
			await e2eExpect(
				builder.getByRole("region", { name: "Posterior chain" }),
			).toBeVisible();
			await builder.getByRole("button", { name: "Close", exact: true }).click();

			await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
			await openPicker();
			await e2eExpect(
				page.getByRole("option", { name: /Posterior chain/ }),
			).toBeVisible();
			await e2eExpect(
				page.getByRole("option", { name: /Lower body/ }),
			).toHaveCount(0);
		},
	);

	e2eTest(
		"keeps the routine picker up to date when a routine is renamed or deleted",
		async ({ page, routinesPage, dashboardPage }) => {
			await page.setViewportSize({ width: 1280, height: 800 });
			const fixture = await createRoutine(page);
			const renamed = `Renamed ${fixture.name}`;
			const nav = page.getByRole("navigation", { name: "Primary" });
			const picker = page.getByRole("dialog", { name: "New Session" });
			const openPicker = async () => {
				await dashboardPage.clickNewWorkout();
				await picker.getByRole("combobox").click();
			};
			const closePicker = async () => {
				// The first press closes the list, the second the dialog.
				await page.keyboard.press("Escape");
				await page.keyboard.press("Escape");
				await e2eExpect(picker).toBeHidden();
			};
			const lowerDayUnder = (routineName: string) =>
				page
					.getByRole("option", { name: /Lower body/ })
					.filter({ hasText: routineName });
			await dashboardPage.goto();
			await openPicker();
			await e2eExpect(lowerDayUnder(fixture.name)).toBeVisible();
			await closePicker();

			// Only in-app navigation from here, so the picker's cached names stay.
			await nav.getByRole("link", { name: "Routines", exact: true }).click();
			const builder = await routinesPage.openBuilder(fixture.name);
			const routineName = builder.getByRole("textbox", {
				name: "Routine name",
			});
			await routineName.fill(renamed);
			await routineName.press("Enter");
			await e2eExpect(
				page.getByRole("dialog", { name: `Build routine: ${renamed}` }),
			).toBeVisible();
			await page.getByRole("button", { name: "Close", exact: true }).click();

			await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
			await openPicker();
			await e2eExpect(lowerDayUnder(renamed)).toBeVisible();
			await closePicker();

			await nav.getByRole("link", { name: "Routines", exact: true }).click();
			await routinesPage.openBuilder(renamed);
			await page
				.getByRole("button", { name: `Delete routine: ${renamed}` })
				.click();
			await page
				.getByRole("alertdialog")
				.getByRole("button", { name: /Delete/ })
				.click();
			await e2eExpect(page.getByRole("dialog")).toHaveCount(0);

			await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
			await openPicker();
			await e2eExpect(picker.getByRole("combobox")).toBeVisible();
			await e2eExpect(lowerDayUnder(renamed)).toHaveCount(0);
		},
	);

	e2eTest(
		"starts an exercise added again from its last set in the day",
		async ({ page, routinesPage }) => {
			await page.setViewportSize({ width: 1280, height: 800 });
			const fixture = await createRoutine(page);
			const [{ name }] = fixture.exercises;
			const [group] = await dayOrder(page, fixture.lower.id);
			await e2eExpect(
				await page.request.patch(`/api/sets/${group.sets[2]}`, {
					data: { reps: 5, weight: 62.5 },
				}),
			).toBeOK();
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(fixture.name);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();

			await builder.getByPlaceholder("Search exercises...").fill(name);
			await page
				.getByRole("option")
				.filter({ has: page.getByText(name, { exact: true }) })
				.click();
			await builder.getByRole("button", { name: "Add exercise" }).click();

			const toggles = groupToggle(builder, name);
			await e2eExpect(toggles).toHaveCount(2);
			await toggles.last().click();
			await e2eExpect(
				builder.getByRole("textbox", { name: "Reps" }),
			).toHaveValue("5");
			await e2eExpect(
				builder.getByRole("textbox", { name: "Weight" }),
			).toHaveValue("62.5");
		},
	);

	e2eTest(
		"reports an add whose response was lost and shows the saved exercise",
		async ({ page, routinesPage }) => {
			const fixture = await createRoutine(page);
			const [{ name }] = fixture.exercises;
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(fixture.name);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();
			await page.route("**/api/set-groups", async (route) => {
				await route.fetch();
				await route.abort();
			});

			await builder.getByPlaceholder("Search exercises...").fill(name);
			await page
				.getByRole("option")
				.filter({ has: page.getByText(name, { exact: true }) })
				.click();
			await builder.getByRole("button", { name: "Add exercise" }).click();

			// The builder says it too, for after the toast expires.
			await e2eExpect(
				builder.getByText(/^Failed to add exercise: /),
			).toBeInViewport();
			await e2eExpect(groupToggle(builder, name)).toHaveCount(2);
		},
	);

	e2eTest(
		"orders groups and sets with the keyboard position picker and keeps focus",
		async ({ page, routinesPage }) => {
			const fixture = await createRoutine(page);
			const [first, second, third] = fixture.exercises.map(({ name }) => name);
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(fixture.name);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();
			await e2eExpect(
				builder.getByRole("switch", { name: "Reorder exercises" }),
			).toHaveCount(0);

			const grip = builder.getByRole("button", { name: `Move ${third}` });
			await grip.focus();
			await page.keyboard.press("Enter");
			const picker = page.getByRole("dialog", { name: `Move ${third}` });
			await picker
				.getByRole("combobox", { name: "New position" })
				.selectOption({ label: `1 · ${first}` });
			const reordered = waitForReorder(page, "/api/set-groups/reorder");
			await picker.getByRole("button", { name: "Move" }).press("Enter");
			e2eExpect((await reordered).ok()).toBe(true);
			await e2eExpect(grip).toBeFocused();
			e2eExpect(
				(await dayOrder(page, fixture.lower.id)).map((group) => group.name),
			).toEqual([third, first, second]);

			await groupToggle(builder, first).click();
			const [, before] = await dayOrder(page, fixture.lower.id);
			const setGrip = builder.getByRole("button", {
				name: `Move set 3 in ${first}`,
			});
			await setGrip.focus();
			await page.keyboard.press("Enter");
			const setPicker = page.getByRole("dialog", {
				name: `Move set 3 in ${first}`,
			});
			const options = setPicker
				.getByRole("combobox", { name: "New position" })
				.locator("option");
			await e2eExpect(options).toHaveCount(3);
			await setPicker
				.getByRole("combobox", { name: "New position" })
				.selectOption({ index: 0 });
			const setsReordered = waitForReorder(page, "/api/sets/reorder");
			await setPicker.getByRole("button", { name: "Move" }).click();
			e2eExpect((await setsReordered).ok()).toBe(true);
			const moved = builder.getByRole("button", {
				name: `Move set 1 in ${first}`,
			});
			await e2eExpect(moved).toBeFocused();
			const [, after] = await dayOrder(page, fixture.lower.id);
			e2eExpect(after.sets).toEqual([
				before.sets[2],
				before.sets[0],
				before.sets[1],
			]);
		},
	);

	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 1280, height: 800 },
	]) {
		e2eTest(
			`shows a failed save above the builder at ${viewport.width}px`,
			{ tag: "@webkit" },
			async ({ page, routinesPage }) => {
				await page.setViewportSize(viewport);
				const fixture = await createRoutine(page);
				await routinesPage.goto();
				const builder = await routinesPage.openBuilder(fixture.name);
				await builder
					.getByRole("navigation", { name: "Workout days" })
					.getByRole("button", { name: /Upper body/ })
					.click();
				await page.route("**/api/routine-days/*", (route) =>
					route.request().method() === "PATCH"
						? route.fulfill({ status: 500, json: { error: "Server error" } })
						: route.continue(),
				);
				const wednesday = builder.getByRole("button", { name: "Wednesday" });
				await wednesday.click();

				const notices = page.getByRole("region", { name: "Notifications" });
				await e2eExpect(
					notices.getByText("Couldn't update the schedule"),
				).toBeVisible();
				await e2eExpect(wednesday).toHaveAttribute("aria-pressed", "false");
				// Playwright refuses the click if the dialog or its backdrop covers it.
				await notices
					.getByRole("button", { name: "Dismiss notification" })
					.click();
				await e2eExpect(
					notices.getByText("Couldn't update the schedule"),
				).toHaveCount(0);
				await e2eExpect(builder).toBeVisible();
			},
		);
	}

	e2eTest.describe("on a touch phone", () => {
		e2eTest.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

		e2eTest(
			"drags a group by its grip within the day and keeps the day list one tap away",
			async ({ page, routinesPage, browserName }) => {
				e2eTest.skip(
					browserName !== "chromium",
					"Touch drags are dispatched through the Chromium DevTools protocol.",
				);
				const fixture = await createRoutine(page);
				const [first, second, third] = fixture.exercises.map(
					({ name }) => name,
				);
				await routinesPage.goto();
				const builder = await routinesPage.openBuilder(fixture.name);
				const days = builder.getByRole("navigation", { name: "Workout days" });
				const lower = days.getByRole("button", { name: /Lower body/ });
				await lower.tap();
				const allDays = builder.getByRole("button", {
					name: "All days",
					exact: true,
				});
				await e2eExpect(allDays).toBeFocused();
				await e2eExpect(days).toBeHidden();

				const grip = builder.getByRole("button", { name: `Move ${first}` });
				const target = groupToggle(builder, third);
				await target.scrollIntoViewIfNeeded();
				await grip.scrollIntoViewIfNeeded();
				const from = await grip.boundingBox();
				const to = await target.boundingBox();
				if (!from || !to) throw new Error("Missing grip or drop target");
				const x = from.x + from.width / 2;
				const startY = from.y + from.height / 2;
				const endY = to.y + to.height - 4;
				const cdp = await page.context().newCDPSession(page);
				const touch = (
					type: "touchStart" | "touchMove" | "touchEnd",
					y?: number,
				) =>
					cdp.send("Input.dispatchTouchEvent", {
						type,
						touchPoints: y === undefined ? [] : [{ x, y }],
					});
				const reordered = waitForReorder(page, "/api/set-groups/reorder");
				await touch("touchStart", startY);
				for (let step = 1; step <= 12; step += 1) {
					await touch("touchMove", startY + ((endY - startY) * step) / 12);
				}
				// The finger lifts while still moving, so the tap below also catches a browser fling.
				await touch("touchEnd");
				// dnd-kit swallows clicks for 50ms (longer on a busy main thread) after a drop.
				// A lifter's next tap comes after the dragged copy settles, so wait for that
				// rather than racing the window, as CI's quicker run did.
				await waitForAnimations(builder);
				e2eExpect((await reordered).ok()).toBe(true);
				e2eExpect(
					(await dayOrder(page, fixture.lower.id)).map((group) => group.name),
				).toEqual([second, third, first]);
				await e2eExpect(
					page.getByRole("dialog", { name: `Move ${first}` }),
				).toHaveCount(0);

				await allDays.tap();
				await e2eExpect(days).toBeVisible();
				await e2eExpect(lower).toBeFocused();
			},
		);
	});

	e2eTest(
		"confirms named deletions and returns to a useful position",
		async ({ page, routinesPage }) => {
			await page.setViewportSize({ width: 1280, height: 800 });
			const fixture = await createRoutine(page);
			const [first, second, third] = fixture.exercises.map(({ name }) => name);
			await routinesPage.goto();
			const builder = await routinesPage.openBuilder(fixture.name);
			await builder
				.getByRole("navigation", { name: "Workout days" })
				.getByRole("button", { name: /Lower body/ })
				.click();

			const remove = builder.getByRole("button", { name: `Delete ${second}` });
			await remove.click();
			const confirmGroup = page.getByRole("alertdialog", {
				name: `Delete ${second}?`,
			});
			await confirmGroup.getByRole("button", { name: "Cancel" }).click();
			await e2eExpect(remove).toBeFocused();
			await remove.click();
			await confirmGroup
				.getByRole("button", { name: "Delete exercise" })
				.click();
			await e2eExpect(groupToggle(builder, third)).toBeFocused();
			await e2eExpect(groupToggle(builder, second)).toHaveCount(0);
			e2eExpect(
				(await dayOrder(page, fixture.lower.id)).map((group) => group.name),
			).toEqual([first, third]);

			await builder
				.getByRole("button", { name: "Delete day: Lower body" })
				.click();
			await page
				.getByRole("alertdialog", { name: "Delete Lower body?" })
				.getByRole("button", { name: "Delete day" })
				.click();
			await e2eExpect(
				builder.getByRole("button", { name: "Add day", exact: true }),
			).toBeFocused();
			await e2eExpect(
				builder
					.getByRole("navigation", { name: "Workout days" })
					.getByRole("button", { name: /Lower body/ }),
			).toHaveCount(0);

			await builder
				.getByRole("button", { name: `Delete routine: ${fixture.name}` })
				.click();
			await page
				.getByRole("alertdialog", { name: `Delete ${fixture.name}?` })
				.getByRole("button", { name: "Delete routine" })
				.click();
			await e2eExpect(builder).toBeHidden();
			await e2eExpect(routinesPage.panel(fixture.name)).toHaveCount(0);
			await e2eExpect(routinesPage.pageHeading).toBeFocused();
		},
	);
});
