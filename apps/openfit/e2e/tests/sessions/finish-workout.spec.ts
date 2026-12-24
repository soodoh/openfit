import type { Page } from "@playwright/test";
import { expect, test } from "@/e2e/fixtures/base.fixture";
import { registerFreshUser } from "@/e2e/utils/auth.helper";
import type { WorkoutResult } from "@/lib/api-types";
import type { Routine } from "@/lib/contracts/routine";
import type { RoutineDay, RoutineDayDetail } from "@/lib/contracts/routine-day";
import type { WorkoutSession } from "@/lib/types";

type Exercise = { id: string; name: string };

async function send<T>(
	page: Page,
	method: "get" | "post" | "patch",
	path: string,
	data?: Record<string, unknown>,
): Promise<T> {
	const response = await page.request[method](path, { data });
	await expect(response).toBeOK();
	return response.json();
}

/** Adds an exercise with one set, then gives that set the values in `set`. */
async function addExercise(
	page: Page,
	owner: { sessionId: string } | { routineDayId: string },
	exercise: Exercise,
	set: Record<string, unknown>,
): Promise<void> {
	const { setGroups } = await send<WorkoutResult>(
		page,
		"post",
		"/api/set-groups",
		{ ...owner, exerciseId: exercise.id, numSets: 1 },
	);
	await send(
		page,
		"patch",
		`/api/sets/${setGroups[setGroups.length - 1].sets[0].id}`,
		set,
	);
}

/** A routine day's exercises and set values, in order. */
async function dayPlan(page: Page, dayId: string) {
	const day = await send<RoutineDayDetail>(
		page,
		"get",
		`/api/routine-days/${dayId}`,
	);
	return day.setGroups.map(({ sets }) =>
		sets.map(({ exercise, type, reps, weight, restTime, rpe, completed }) => ({
			exercise: exercise?.name,
			type,
			reps,
			weight,
			restTime,
			rpe,
			completed,
		})),
	);
}

/** Opens a page from the navigation: a page load would empty the app's cached data. */
async function follow(
	page: Page,
	link: "Dashboard" | "Routines",
): Promise<void> {
	await page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: link })
		.click();
	await expect(page).toHaveURL(link === "Dashboard" ? "/" : "/routines");
}

const LOGGED = { type: "NORMAL", reps: 5, weight: 82.5, restTime: 90, rpe: 8 };
const WARMUP = { type: "WARMUP", reps: 12, weight: 20, restTime: 30, rpe: 6 };

test.describe("Finish a workout with its routine", { tag: "@webkit" }, () => {
	let exercises: Exercise[];

	test.beforeEach(async ({ page, baseURL, isMobile }) => {
		if (!isMobile) await page.setViewportSize({ width: 390, height: 664 });
		await page.emulateMedia({ reducedMotion: "reduce" });
		// Its own lifter, so the workout can't collide with another test's current one.
		await registerFreshUser(page, baseURL, "finish", "Finish Tester");
		({ page: exercises } = await send<{ page: Exercise[] }>(
			page,
			"get",
			"/api/exercises?limit=2",
		));
		expect(exercises).toHaveLength(2);
	});

	/** The plan a routine day should hold after finishing a workout with both exercises. */
	const finishedPlan = () => [
		[{ exercise: exercises[0].name, ...LOGGED, completed: false }],
		[{ exercise: exercises[1].name, ...WARMUP, completed: false }],
	];

	test("updates the routine day the workout came from", async ({
		page,
		routinesPage,
		workoutPage,
	}) => {
		const routine = await send<Routine>(page, "post", "/api/routines", {
			name: "Push block",
		});
		const day = await send<RoutineDay>(page, "post", "/api/routine-days", {
			routineId: routine.id,
			description: "Push day",
		});
		await addExercise(page, { routineDayId: day.id }, exercises[0], {
			reps: 3,
			weight: 60,
		});
		const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
			templateId: day.id,
		});
		await send(page, "patch", `/api/sets/${session.setGroups[0].sets[0].id}`, {
			...LOGGED,
			completed: true,
		});
		await addExercise(page, { sessionId: session.id }, exercises[1], WARMUP);

		// Load Routines first, so that its cached data has to be refreshed later.
		await routinesPage.goto();
		await page.getByRole("link", { name: "Resume workout" }).click();
		await workoutPage.clickFinishSession();
		const review = page.getByRole("dialog", { name: "Finish Workout" });
		await review
			.getByRole("checkbox", { name: "Update routine template with changes" })
			.click();
		await workoutPage.confirmFinishSession();

		await expect(page).toHaveURL("/logs");
		await expect(
			page.getByText("Routine template updated", { exact: true }),
		).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Resume workout" }),
		).toHaveCount(0);
		expect(await dayPlan(page, day.id)).toEqual(finishedPlan());

		await follow(page, "Routines");
		const builder = await routinesPage.openBuilder("Push block");
		await builder
			.getByRole("navigation", { name: "Workout days" })
			.getByRole("button", { name: /Push day/ })
			.click();
		for (const { name } of exercises) {
			await expect(
				builder.getByRole("button", { name: `Move ${name}`, exact: true }),
			).toBeVisible();
		}
	});

	test("saves one new routine, even when the first response is lost", async ({
		page,
		routinesPage,
		workoutPage,
	}) => {
		const session = await send<WorkoutSession>(page, "post", "/api/sessions", {
			name: "Garage push",
		});
		await addExercise(page, { sessionId: session.id }, exercises[0], {
			...LOGGED,
			completed: true,
		});
		await addExercise(page, { sessionId: session.id }, exercises[1], WARMUP);
		let attempts = 0;
		await page.route(`**/api/sessions/${session.id}/finish`, async (route) => {
			attempts += 1;
			if (attempts === 1) {
				// The server saves the workout, but the lifter never hears about it.
				await route.fetch();
				await route.abort("connectionreset");
			} else {
				await route.continue();
			}
		});

		// Load Routines first, so that its cached data has to be refreshed later.
		await routinesPage.goto();
		await page.getByRole("link", { name: "Resume workout" }).click();
		await workoutPage.clickFinishSession();
		const review = page.getByRole("dialog", { name: "Finish Workout" });
		await review
			.getByRole("checkbox", { name: "Save as a new routine" })
			.click();
		const routineName = review.getByRole("textbox", { name: "Routine Name" });
		await expect(routineName).toHaveValue("Garage push");
		await routineName.fill("Garage block");
		const finish = review.getByRole("button", { name: "Finish Workout" });
		await finish.click();
		await expect(
			review.getByText("Failed to finish workout.", { exact: false }),
		).toBeInViewport();
		await expect(routineName).toHaveValue("Garage block");
		expect(attempts).toBe(1);
		await finish.click();

		await expect(page).toHaveURL("/logs");
		await expect(
			page.getByText("Saved as new routine", { exact: true }),
		).toBeVisible();
		expect(attempts).toBe(2);

		await follow(page, "Routines");
		await expect(routinesPage.routinePanels).toHaveCount(1);
		await expect(routinesPage.panel("Garage block")).toContainText(
			"Garage push",
		);
		const { page: routines } = await send<{ page: Routine[] }>(
			page,
			"get",
			"/api/routines",
		);
		expect(routines).toHaveLength(1);
		expect(routines[0].routineDays).toHaveLength(1);
		expect(await dayPlan(page, routines[0].routineDays[0].id)).toEqual(
			finishedPlan(),
		);
	});

	test("shows a new record on the dashboard", async ({
		page,
		dashboardPage,
		workoutPage,
	}) => {
		const [exercise] = exercises;
		const end = Date.now() - 24 * 60 * 60_000;
		const earlier = await send<WorkoutSession>(page, "post", "/api/sessions", {
			name: "Earlier push",
			startTime: end - 30 * 60_000,
			endTime: end,
		});
		await addExercise(page, { sessionId: earlier.id }, exercise, {
			reps: 5,
			weight: 100,
			completed: true,
		});
		const routine = await send<Routine>(page, "post", "/api/routines", {
			name: "Push block",
		});
		const day = await send<RoutineDay>(page, "post", "/api/routine-days", {
			routineId: routine.id,
			description: "Push day",
			weekdays: [0, 1, 2, 3, 4, 5, 6],
		});
		await send(page, "post", "/api/set-groups", {
			routineDayId: day.id,
			exerciseId: exercise.id,
			numSets: 2,
		});

		await dashboardPage.goto();
		const heaviest = dashboardPage.progress
			.getByRole("button", { name: exercise.name })
			.locator('[data-record-metric="heaviestWeight"] dd');
		await expect(heaviest).toContainText(/^100 /);

		// The workout opens from the response, so it needs no answer from here.
		await page.route("**/api/sessions/current", () => {});
		await dashboardPage.startButton("Push day").click();
		await expect(workoutPage.sessionTitle).toHaveText("Push day");
		await page.unroute("**/api/sessions/current");

		for (const [index, weight] of ["110", "120"].entries()) {
			const set = workoutPage.activeWorkout.getByRole("group", {
				name: `set ${index + 1} for ${exercise.name}`,
			});
			await set.getByRole("textbox", { name: /^Weight/ }).fill(weight);
			await set.getByRole("textbox", { name: "Reps" }).fill("5");
			await set.getByRole("button", { name: /^Log / }).click();
			await expect(
				set.getByRole("button", { name: /^Logged: unmark/ }),
			).toBeVisible();
		}
		await workoutPage.clickFinishSession();
		await workoutPage.confirmFinishSession();
		await expect(page).toHaveURL("/logs");
		await expect(
			page.getByRole("link", { name: "Resume workout" }),
		).toHaveCount(0);

		await follow(page, "Dashboard");
		await expect(heaviest).toContainText(/^120 /);
	});
});
