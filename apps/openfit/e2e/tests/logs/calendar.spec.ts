import { createHash, randomUUID } from "node:crypto";
import type { Page, TestInfo } from "@playwright/test";
import {
	expect as e2eExpect,
	test as e2eTest,
} from "@/e2e/fixtures/base.fixture";
import type { LogsPage } from "@/e2e/pages/logs.page";
import type { WorkoutSession } from "@/lib/types";

type Fixture = {
	/** The fixed "today", which is also the busy day. */
	today: Date;
	tag: string;
	at: (day: number, time: string) => Date;
	ids: string[];
};

/**
 * The behavioral account is shared across projects, so each test logs workouts in its own
 * future month and freezes the browser clock there.
 */
function fixtureMonth(testInfo: TestInfo): Fixture {
	const digest = createHash("sha256")
		.update(`${testInfo.project.name}:${testInfo.titlePath.join("/")}`)
		.digest();
	const year = 2100 + (digest.readUInt16BE(0) % 800);
	const month = digest[2] % 12;
	const at = (day: number, time: string) => {
		const [hours, minutes] = time.split(":").map(Number);
		return new Date(Date.UTC(year, month, day, hours, minutes));
	};
	return {
		today: at(14, "10:00"),
		tag: randomUUID().slice(0, 8),
		at,
		ids: [],
	};
}

async function logWorkout(
	page: Page,
	fixture: Fixture,
	data: {
		name: string;
		start: Date;
		minutes: number;
		impression?: number;
		notes?: string;
	},
): Promise<string> {
	const response = await page.request.post("/api/sessions", {
		data: {
			name: `${data.name} ${fixture.tag}`,
			startTime: data.start.valueOf(),
			endTime: data.start.valueOf() + data.minutes * 60_000,
			impression: data.impression,
			notes: data.notes,
		},
	});
	await e2eExpect(response).toBeOK();
	const session: WorkoutSession = await response.json();
	fixture.ids.push(session.id);
	return session.id;
}

async function removeWorkouts(page: Page, fixture: Fixture): Promise<void> {
	for (const id of fixture.ids) {
		const response = await page.request.delete(`/api/sessions/${id}`);
		e2eExpect([200, 404]).toContain(response.status());
	}
}

/** Four workouts on the busy day, logged out of order, plus one the next day. */
async function logBusyDay(page: Page, fixture: Fixture): Promise<void> {
	const { at } = fixture;
	await logWorkout(page, fixture, {
		name: "Recovery walk",
		start: at(14, "19:30"),
		minutes: 15,
		impression: 3,
		notes: "Calves felt tight",
	});
	await logWorkout(page, fixture, {
		name: "Push day",
		start: at(14, "07:00"),
		minutes: 46,
		impression: 4,
	});
	await logWorkout(page, fixture, {
		name: "Lower body",
		start: at(14, "17:10"),
		minutes: 64,
		impression: 5,
	});
	await logWorkout(page, fixture, {
		name: "Lunch mobility",
		start: at(14, "12:15"),
		minutes: 17,
	});
	await logWorkout(page, fixture, {
		name: "Pull day",
		start: at(15, "17:45"),
		minutes: 52,
		impression: 5,
	});
}

async function openLogs(
	page: Page,
	logsPage: LogsPage,
	fixture: Fixture,
): Promise<void> {
	await page.clock.setFixedTime(fixture.today);
	await logsPage.goto();
	await e2eExpect(
		logsPage.dayPanel(fixture.today).getByText("4 workouts"),
	).toBeVisible();
}

e2eTest.describe("Workout Logs", () => {
	e2eTest.use({ timezoneId: "UTC", locale: "en-US" });

	e2eTest(
		"lists every workout on a busy day at 320px with seven reachable day targets",
		async ({ page, logsPage }, testInfo) => {
			const fixture = fixtureMonth(testInfo);
			const { tag, today, at } = fixture;
			try {
				await logBusyDay(page, fixture);
				await page.setViewportSize({ width: 320, height: 720 });
				await openLogs(page, logsPage, fixture);

				const panel = logsPage.dayPanel(today);
				await e2eExpect(
					panel.getByRole("listitem").getByRole("button"),
				).toHaveText([
					new RegExp(`^Push day ${tag}7:00 AM · 46 min`),
					new RegExp(`^Lunch mobility ${tag}12:15 PM · 17 min · Unrated`),
					new RegExp(`^Lower body ${tag}5:10 PM · 1h 4m`),
					new RegExp(`^Recovery walk ${tag}7:30 PM · 15 min`),
				]);
				await e2eExpect(logsPage.day(today, 4)).toHaveAttribute(
					"aria-current",
					"date",
				);
				await e2eExpect(page.getByText(/\+\d+ more/)).toHaveCount(0);

				// Seven non-overlapping 44px targets in each week, without horizontal scrolling.
				const boxes = await logsPage
					.allDays()
					.evaluateAll((days) =>
						days.slice(0, 7).map((day) => day.getBoundingClientRect().toJSON()),
					);
				e2eExpect(boxes).toHaveLength(7);
				for (const [index, box] of boxes.entries()) {
					e2eExpect(box.width).toBeGreaterThanOrEqual(44);
					e2eExpect(box.height).toBeGreaterThanOrEqual(44);
					if (index > 0) {
						e2eExpect(box.left).toBeGreaterThanOrEqual(boxes[index - 1].right);
					}
				}
				e2eExpect(
					await page.evaluate(
						() =>
							document.documentElement.scrollWidth <=
							document.documentElement.clientWidth,
					),
				).toBe(true);
				for (const control of [
					logsPage.previousMonthButton,
					logsPage.todayButton,
					logsPage.nextMonthButton,
				]) {
					const box = await control.boundingBox();
					e2eExpect(box?.height).toBeGreaterThanOrEqual(44);
					e2eExpect(box?.width).toBeGreaterThanOrEqual(44);
				}

				// Keyboard: arrows move between days, Enter selects.
				await logsPage.day(today, 4).focus();
				await page.keyboard.press("ArrowRight");
				await e2eExpect(logsPage.day(at(15, "00:00"), 1)).toBeFocused();
				await page.keyboard.press("ArrowRight");
				const empty = at(16, "00:00");
				await e2eExpect(logsPage.day(empty, 0)).toBeFocused();
				await page.keyboard.press("Enter");
				await e2eExpect(
					logsPage.dayPanel(empty).getByText("No workouts logged on this day."),
				).toBeVisible();
				await e2eExpect(
					logsPage
						.dayPanel(empty)
						.getByRole("button", { name: /^Add workout on/ }),
				).toBeVisible();

				// A filtered-out day reads differently from an unlogged one.
				await logsPage.day(today).click();
				await logsPage.filterByRating("5 stars");
				await e2eExpect(logsPage.day(today, 1)).toBeVisible();
				await logsPage.searchInput.fill(`Pull day ${tag}`);
				await e2eExpect(
					logsPage
						.dayPanel(today)
						.getByText("No workouts match your filters on this day."),
				).toBeVisible();
				await e2eExpect(logsPage.day(at(15, "00:00"), 1)).toBeVisible();
			} finally {
				await removeWorkouts(page, fixture);
			}
		},
	);

	e2eTest(
		"edits from the shared detail and keeps the browsing context",
		async ({ page, logsPage }, testInfo) => {
			const fixture = fixtureMonth(testInfo);
			const { tag, today, at } = fixture;
			try {
				await logBusyDay(page, fixture);
				await openLogs(page, logsPage, fixture);
				await logsPage.searchInput.fill(tag);

				const walk = logsPage.workoutRow(today, "Recovery walk");
				await walk.click();
				let detail = logsPage.dialog(`Recovery walk ${tag}`);
				await e2eExpect(detail.getByText("Calves felt tight")).toBeVisible();

				// Cancel and Save both return to the same detail.
				await detail.getByRole("button", { name: "Edit workout" }).click();
				const form = logsPage.dialog("Edit workout");
				await form.getByRole("textbox", { name: /Notes/ }).fill("Easy pace");
				await page.keyboard.press("Escape");
				await e2eExpect(
					form.getByRole("textbox", { name: /Notes/ }),
				).toHaveValue("Easy pace");
				await form.getByRole("button", { name: "Cancel", exact: true }).click();
				await e2eExpect(
					detail.getByRole("button", { name: "Edit workout" }),
				).toBeFocused();
				await e2eExpect(detail.getByText("Calves felt tight")).toBeVisible();

				await detail.getByRole("button", { name: "Edit workout" }).click();
				await form.getByRole("textbox", { name: /Notes/ }).fill("Easy pace");
				await form.getByRole("radio", { name: "5 stars" }).check();
				await form.getByRole("button", { name: "Save workout" }).click();
				await e2eExpect(detail.getByText("Easy pace")).toBeVisible();
				await e2eExpect(detail.getByText("5 / 5")).toBeVisible();

				// A saved rating can be cleared again.
				await detail.getByRole("button", { name: "Edit workout" }).click();
				await form.getByRole("radio", { name: "Unrated" }).check();
				await form.getByRole("button", { name: "Save workout" }).click();
				await e2eExpect(detail.getByText("Unrated")).toBeVisible();
				await detail.getByRole("button", { name: "Close" }).click();
				await e2eExpect(walk).toBeFocused();

				// List opens the same detail.
				await logsPage.listButton.click();
				await logsPage.listCard(`Recovery walk ${tag}`).click();
				detail = logsPage.dialog(`Recovery walk ${tag}`);
				await e2eExpect(detail.getByText("Easy pace")).toBeVisible();
				await detail.getByRole("button", { name: "Close" }).click();
				await logsPage.calendarButton.click();

				// Moving the workout keeps the day, month and filters, and focuses the panel.
				await walk.click();
				await detail.getByRole("button", { name: "Edit workout" }).click();
				const next = at(15, "00:00");
				const nextDate = next.toISOString().slice(0, 10);
				await form.getByLabel("Start date").fill(nextDate);
				await form.getByLabel("End date").fill(nextDate);
				await form.getByRole("button", { name: "Save workout" }).click();
				await e2eExpect(
					detail.getByRole("button", { name: "Edit workout" }),
				).toBeVisible();
				await detail.getByRole("button", { name: "Close" }).click();
				const panel = logsPage.dayPanel(today);
				await e2eExpect(panel.getByRole("heading", { level: 2 })).toBeFocused();
				await e2eExpect(panel.getByText("3 workouts")).toBeVisible();
				await e2eExpect(logsPage.day(next, 2)).toBeVisible();
				await e2eExpect(logsPage.searchInput).toHaveValue(tag);

				// Delete is confirmed separately; afterwards focus stays on the day.
				await logsPage.workoutRow(today, "Lunch mobility").click();
				detail = logsPage.dialog(`Lunch mobility ${tag}`);
				await detail.getByRole("button", { name: "Delete workout" }).click();
				const confirm = logsPage.dialog("Delete workout?");
				await confirm.getByRole("button", { name: "Cancel" }).click();
				await detail.getByRole("button", { name: "Delete workout" }).click();
				await confirm.getByRole("button", { name: "Delete workout" }).click();
				await e2eExpect(page.getByRole("dialog")).toHaveCount(0);
				await e2eExpect(panel.getByRole("heading", { level: 2 })).toBeFocused();
				await e2eExpect(panel.getByText("2 workouts")).toBeVisible();
			} finally {
				await removeWorkouts(page, fixture);
			}
		},
	);

	e2eTest(
		"changes month, returns with Today and opens the add-workout form for a day",
		async ({ page, logsPage }, testInfo) => {
			const fixture = fixtureMonth(testInfo);
			const { today, at } = fixture;
			try {
				await logBusyDay(page, fixture);
				await openLogs(page, logsPage, fixture);
				const current = today.toLocaleDateString("en-US", {
					month: "long",
					year: "numeric",
					timeZone: "UTC",
				});

				await logsPage.nextMonthButton.click();
				const first = new Date(
					Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1),
				);
				await e2eExpect(logsPage.dayPanel(first)).toBeVisible();
				await e2eExpect(logsPage.monthHeading(current)).toHaveCount(0);
				await logsPage.todayButton.click();
				await e2eExpect(logsPage.monthHeading(current)).toBeVisible();
				await e2eExpect(logsPage.day(today, 4)).toHaveAttribute(
					"aria-pressed",
					"true",
				);

				const empty = at(16, "00:00");
				await logsPage.day(empty, 0).click();
				await logsPage
					.dayPanel(empty)
					.getByRole("button", { name: /^Add workout on/ })
					.click();
				const create = page.getByRole("dialog", { name: "New Session" });
				const label = empty.toLocaleDateString("en-US", {
					month: "short",
					day: "numeric",
					timeZone: "UTC",
				});
				await e2eExpect(create.getByText(`${label}, 9:00 AM`)).toBeVisible();
				await page.keyboard.press("Escape");
				await e2eExpect(create).toBeHidden();
			} finally {
				await removeWorkouts(page, fixture);
			}
		},
	);
});
