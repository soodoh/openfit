import {
	type QueryClient,
	type QueryKey,
	QueryObserver,
} from "@tanstack/react-query";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";
import type { WorkoutResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { RequestError } from "@/lib/request-helpers";
import type { WorkoutSession } from "@/lib/types";
import type { WorkoutOwner } from "@/lib/workout-plan";
import { mockJsonError } from "@/test/fetch";
import {
	createRoutineDay,
	createRoutineDayDetail,
	createWorkoutSession,
	createWorkoutSessionSummary,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import {
	findSavedSet,
	saveAddedExercise,
	saveDeletion,
	saveFinishedSession,
	saveNewSession,
	savePositionChange,
	saveProfileBodyWeight,
	saveRoutineDay,
	saveRoutineDayDeletion,
	saveSessionDeletion,
	saveSessionEdit,
	saveSetEdit,
	saveWorkoutChange,
} from "./workout-cache";

const FINISHED = new Date("2026-01-01T01:00:00.000Z");

const SESSION = queryKeys.sessions.detail("session-1");
const CURRENT = queryKeys.sessions.current();
const LOGS = queryKeys.sessions.lists();
const CALENDAR = queryKeys.sessions.byDateRange(0, 1);
const DAY = queryKeys.routineDays.detail("routine-day-1");
const DAY_SEARCH = queryKeys.routineDays.search("push");
const ROUTINES = queryKeys.routines.lists();
const ROUTINE = queryKeys.routines.detail("routine-1");
const OTHER_ROUTINE = queryKeys.routines.detail("routine-2");
const STATS = queryKeys.dashboard.stats();
const RECENT = queryKeys.dashboard.recentSessions();
const SCHEDULED = queryKeys.dashboard.todayWorkouts(1);
const HISTORY = queryKeys.exercises.history("exercise-1");
const PREVIOUS = queryKeys.exercises.lastPerformance(["exercise-1"]);
const EXERCISES = queryKeys.exercises.lists();
/** What goes stale when a change can affect records. */
const RECORD_KEYS = [STATS, RECENT, SCHEDULED, HISTORY, PREVIOUS];

/** `sets` in one set group of a session. */
const session = (...sets: WorkoutSetOverrides[]) =>
	createWorkoutSession({ setGroups: [{ id: "set-group-1", sets }] });
const finishedSession = (...sets: WorkoutSetOverrides[]) =>
	createWorkoutSession({
		endTime: FINISHED,
		setGroups: [{ id: "set-group-1", sets }],
	});
const routineDay = (...sets: WorkoutSetOverrides[]) =>
	createRoutineDayDetail({ setGroups: [{ id: "set-group-1", sets }] });

const otherSession = createWorkoutSession({
	id: "session-2",
	endTime: FINISHED,
	setGroups: [{ id: "set-group-2", sets: [{ id: "set-9" }] }],
});

describe("workout cache", () => {
	let queryClient: QueryClient;

	beforeEach(() => {
		queryClient = createTestQueryClient({
			defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
		});
		for (const queryKey of [
			CALENDAR,
			DAY_SEARCH,
			ROUTINES,
			STATS,
			RECENT,
			SCHEDULED,
			HISTORY,
			PREVIOUS,
			EXERCISES,
		]) {
			queryClient.setQueryData(queryKey, []);
		}
		queryClient.setQueryData(CALENDAR, [createWorkoutSessionSummary()]);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const cached = (queryKey: QueryKey) => queryClient.getQueryData(queryKey);

	const staleKeys = () =>
		queryClient
			.getQueryCache()
			.findAll({ predicate: ({ state }) => state.isInvalidated })
			.map(({ queryKey }) => queryKey);

	function cacheSession(workout: WorkoutSession, current = workout) {
		queryClient.setQueryData(SESSION, workout);
		queryClient.setQueryData(CURRENT, current);
		queryClient.setQueryData(LOGS, [otherSession, workout]);
	}

	/** Answers every request for a workout with `workout`, and counts them. */
	function serve(workout: WorkoutResult | (() => Promise<WorkoutResult>)) {
		const fetchMock = vi.fn(async (_url: string) =>
			Response.json(typeof workout === "function" ? await workout() : workout),
		);
		vi.stubGlobal("fetch", fetchMock);
		return fetchMock;
	}

	/** Holds every request for a workout until it is answered, oldest first. */
	function holdFetches() {
		const answers: ((workout: WorkoutResult) => void)[] = [];
		const fetchMock = serve(() => {
			const answer = Promise.withResolvers<WorkoutResult>();
			answers.push(answer.resolve);
			return answer.promise;
		});
		return { fetchMock, answers };
	}

	describe("a set edit answered alone", () => {
		it("updates every copy of an unfinished session and refreshes nothing", async () => {
			const fetchMock = serve(session());
			cacheSession(session({ id: "set-1" }, { id: "set-2" }));
			const saved = session(
				{ id: "set-1", completed: true, reps: 6 },
				{ id: "set-2" },
			);

			await expect(
				saveSetEdit(
					queryClient,
					{ id: "set-1", completed: true, reps: 6 },
					async () => saved,
				),
			).resolves.toEqual(saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("updates a finished session and marks what depends on records stale", async () => {
			const active = createWorkoutSession({ id: "session-3" });
			cacheSession(finishedSession({ id: "set-1" }), active);
			const saved = finishedSession({ id: "set-1", weight: 140 });

			await saveSetEdit(
				queryClient,
				{ id: "set-1", weight: 140 },
				async () => saved,
			);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(active);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual(RECORD_KEYS);
		});

		it("updates a routine day and marks only the scheduled workouts stale", async () => {
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			const saved = routineDay({ id: "set-1", restTime: 30 });

			await saveSetEdit(
				queryClient,
				{ id: "set-1", restTime: 30 },
				async () => saved,
			);

			expect(cached(DAY)).toEqual(saved);
			expect(staleKeys()).toEqual([SCHEDULED]);
		});

		it("keeps a Logs list that was already stale stale", async () => {
			cacheSession(session({ id: "set-1" }));
			await queryClient.invalidateQueries({ queryKey: LOGS });

			await saveSetEdit(queryClient, { id: "set-1", reps: 6 }, async () =>
				session({ id: "set-1", reps: 6 }),
			);

			expect(staleKeys()).toEqual([LOGS]);
		});

		it("changes nothing when it fails", async () => {
			const before = session({ id: "set-1" });
			cacheSession(before);

			await expect(
				saveSetEdit(queryClient, { id: "set-1", reps: 6 }, async () => {
					throw new Error("Failed to update set");
				}),
			).rejects.toThrow("Failed to update set");

			expect(cached(SESSION)).toEqual(before);
			expect(cached(CURRENT)).toEqual(before);
			expect(cached(LOGS)).toEqual([otherSession, before]);
			expect(staleKeys()).toEqual([]);
		});
	});

	describe("a set edit that overlapped another change", () => {
		const before = session({ id: "set-1" }, { id: "set-2" });

		/** Starts an edit that is answered with `workout` once `answer` is called. */
		function startEdit(
			edit: Parameters<typeof saveSetEdit>[1],
			workout: WorkoutResult,
		) {
			const response = Promise.withResolvers<WorkoutResult>();
			const saved = saveSetEdit(queryClient, edit, () => response.promise);
			return {
				answer: async () => {
					response.resolve(workout);
					await saved;
				},
				fail: async () => {
					response.reject(new Error("Failed to update set"));
					await expect(saved).rejects.toThrow("Failed to update set");
				},
			};
		}

		const twoSets = {
			change: "two sets",
			second: { id: "set-2", reps: 6 },
			afterBoth: [
				{ id: "set-1", weight: 140 },
				{ id: "set-2", reps: 6 },
			],
		};
		const twoFields = {
			change: "two fields of one set",
			second: { id: "set-1", reps: 6 },
			afterBoth: [{ id: "set-1", weight: 140, reps: 6 }, { id: "set-2" }],
		};
		it.each([
			{ ...twoSets, order: "in order", late: false },
			{ ...twoSets, order: "out of order", late: true },
			{ ...twoFields, order: "in order", late: false },
			{ ...twoFields, order: "out of order", late: true },
		])(
			"keeps both edits of $change answered $order, then matches the server",
			async ({ second, afterBoth, late }) => {
				cacheSession(before);
				const refetched = Promise.withResolvers<WorkoutResult>();
				const fetchMock = serve(() => refetched.promise);
				const edits = [
					startEdit(
						{ id: "set-1", weight: 140 },
						session({ id: "set-1", weight: 140 }, { id: "set-2" }),
					),
					startEdit(second, session(...afterBoth)),
				];

				for (const edit of late ? edits.reverse() : edits) await edit.answer();

				const both = session(...afterBoth);
				expect(cached(SESSION)).toEqual(both);
				expect(cached(CURRENT)).toEqual(both);
				expect(cached(LOGS)).toEqual([otherSession, both]);

				const server = { ...both, name: "Renamed elsewhere" };
				refetched.resolve(server);
				await vi.waitFor(() => expect(cached(SESSION)).toEqual(server));
				expect(cached(CURRENT)).toEqual(server);
				expect(cached(LOGS)).toEqual([otherSession, server]);
				expect(staleKeys()).toEqual([]);
				expect(new Set(fetchMock.mock.calls.flat())).toEqual(
					new Set(["/api/sessions/session-1"]),
				);
			},
		);

		it("shows the unit an edit chose", async () => {
			cacheSession(before);
			serve(() => new Promise(() => {}));
			const seconds = { id: "sec", name: "Seconds" };
			const kilograms = { id: "kg", name: "kg" };
			const reps = startEdit(
				{ id: "set-1", repetitionUnitId: "sec" },
				session({ id: "set-1", repetitionUnit: seconds }, { id: "set-2" }),
			);
			const after = session(
				{ id: "set-1", repetitionUnit: seconds, weightUnit: kilograms },
				{ id: "set-2" },
			);
			const weight = startEdit({ id: "set-1", weightUnitId: "kg" }, after);

			await weight.answer();
			await reps.answer();

			expect(cached(CURRENT)).toEqual(after);
		});

		it("does the same for a routine day", async () => {
			queryClient.setQueryData(
				DAY,
				routineDay({ id: "set-1" }, { id: "set-2" }),
			);
			const both = routineDay(
				{ id: "set-1", reps: 5 },
				{ id: "set-2", reps: 6 },
			);
			const server = { ...both, description: "Renamed elsewhere" };
			const refetched = Promise.withResolvers<WorkoutResult>();
			const fetchMock = serve(() => refetched.promise);
			const first = startEdit(
				{ id: "set-1", reps: 5 },
				routineDay({ id: "set-1", reps: 5 }, { id: "set-2" }),
			);
			const second = startEdit({ id: "set-2", reps: 6 }, both);

			await second.answer();
			await first.answer();

			expect(cached(DAY)).toEqual(both);
			expect(staleKeys()).toEqual([SCHEDULED]);
			refetched.resolve(server);
			await vi.waitFor(() => expect(cached(DAY)).toEqual(server));
			expect(fetchMock).toHaveBeenCalledWith("/api/routine-days/routine-day-1");
		});

		it("refetches when the overlapping edit failed", async () => {
			cacheSession(before);
			const server = session({ id: "set-1", weight: 140 }, { id: "set-2" });
			serve(server);
			const saved = startEdit({ id: "set-1", weight: 140 }, server);
			const failed = startEdit({ id: "set-2", reps: 6 }, server);

			await saved.answer();
			await failed.fail();

			await vi.waitFor(() => expect(cached(SESSION)).toEqual(server));
			expect(cached(CURRENT)).toEqual(server);
		});

		it("doesn't bring back a set that was deleted meanwhile", async () => {
			cacheSession(before);
			const deleted = session({ id: "set-1" });
			serve(deleted);
			const edit = startEdit({ id: "set-2", reps: 6 }, before);
			const deletion = saveDeletion(
				queryClient,
				{ type: "session", id: "session-1" },
				"set-2",
				async () => deleted,
			);

			await edit.answer();
			await deletion;

			expect(cached(CURRENT)).toEqual(deleted);
			expect(cached(SESSION)).toEqual(deleted);
			expect(cached(LOGS)).toEqual([otherSession, deleted]);
		});

		it("ignores a refetch that a later change made out of date", async () => {
			cacheSession(before);
			const refetched = Promise.withResolvers<WorkoutResult>();
			serve(() => refetched.promise);
			const both = session({ id: "set-1", reps: 5 }, { id: "set-2", reps: 6 });
			const first = startEdit({ id: "set-1", reps: 5 }, both);
			const second = startEdit({ id: "set-2", reps: 6 }, both);
			await first.answer();
			await second.answer();

			const latest = session({ id: "set-1", reps: 4 }, { id: "set-2" });
			await startEdit({ id: "set-1", reps: 4 }, latest).answer();
			refetched.resolve(both);
			await vi.waitFor(() => expect(fetch).toHaveResolved());

			expect(cached(SESSION)).toEqual(latest);
			expect(cached(CURRENT)).toEqual(latest);
		});

		it("marks the workout stale when it can't be refetched", async () => {
			cacheSession(before);
			vi.stubGlobal("fetch", mockJsonError("Unavailable", { status: 503 }));
			const both = session({ id: "set-1", reps: 5 }, { id: "set-2", reps: 6 });
			const first = startEdit({ id: "set-1", reps: 5 }, both);
			const second = startEdit({ id: "set-2", reps: 6 }, both);

			await first.answer();
			await second.answer();

			await vi.waitFor(() =>
				expect(staleKeys()).toEqual([SESSION, CURRENT, LOGS]),
			);
			expect(cached(CURRENT)).toEqual(both);
		});
	});

	describe("an addition or set group change answered alone", () => {
		it("updates every copy of an unfinished session and refreshes nothing", async () => {
			const fetchMock = serve(session());
			cacheSession(session({ id: "set-1" }));
			const saved = session({ id: "set-1" }, { id: "set-2" });

			await expect(
				saveWorkoutChange(queryClient, async () => saved),
			).resolves.toEqual(saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("updates a finished session and marks what depends on records stale", async () => {
			cacheSession(
				finishedSession({ id: "set-1" }),
				createWorkoutSession({ id: "session-3" }),
			);
			const saved = finishedSession({ id: "set-1" }, { id: "set-2" });

			await saveWorkoutChange(queryClient, async () => saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual(RECORD_KEYS);
		});

		it("updates a routine day and marks only the scheduled workouts stale", async () => {
			const fetchMock = serve(routineDay());
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			const saved = routineDay({ id: "set-1" }, { id: "set-2" });

			await saveWorkoutChange(queryClient, async () => saved);

			expect(cached(DAY)).toEqual(saved);
			expect(staleKeys()).toEqual([SCHEDULED]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("changes nothing when it fails", async () => {
			const fetchMock = serve(session());
			const before = finishedSession({ id: "set-1" });
			cacheSession(before);

			await expect(
				saveWorkoutChange(queryClient, async () => {
					throw new Error("Failed to create set");
				}),
			).rejects.toThrow("Failed to create set");

			expect(cached(SESSION)).toEqual(before);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).not.toHaveBeenCalled();
		});
	});

	describe("an addition or set group change that overlapped another change", () => {
		const before = session({ id: "set-1" });
		const added = session({ id: "set-1" }, { id: "set-2" });
		const both = session({ id: "set-1", reps: 6 }, { id: "set-2" });

		/** Starts an addition and a set edit, both still waiting for an answer. */
		function startBoth() {
			const addition = Promise.withResolvers<WorkoutResult>();
			const edit = Promise.withResolvers<WorkoutResult>();
			let additionSettled = false;
			const additionSaved = saveWorkoutChange(
				queryClient,
				() => addition.promise,
			).then(() => {
				additionSettled = true;
			});
			const editSaved = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => edit.promise,
			);
			return {
				isAdditionSettled: () => additionSettled,
				answerAddition: (workout: WorkoutResult) => addition.resolve(workout),
				answerEdit: async (workout: WorkoutResult) => {
					edit.resolve(workout);
					await editSaved;
				},
				additionSaved,
			};
		}

		it("stays pending until the refetched workout is cached", async () => {
			cacheSession(before);
			const { fetchMock, answers } = holdFetches();
			const changes = startBoth();
			await changes.answerEdit(both);
			changes.answerAddition(added);
			await vi.waitFor(() => expect(answers).toHaveLength(2));

			expect(changes.isAdditionSettled()).toBe(false);
			// Older than the edit, so it isn't written as it is.
			expect(cached(SESSION)).not.toEqual(added);
			answers[1]?.(both);
			await changes.additionSaved;

			expect(cached(SESSION)).toEqual(both);
			expect(cached(CURRENT)).toEqual(both);
			expect(cached(LOGS)).toEqual([otherSession, both]);
			expect(staleKeys()).toEqual([]);
			expect(new Set(fetchMock.mock.calls.flat())).toEqual(
				new Set(["/api/sessions/session-1"]),
			);
		});

		it("waits for the newer refetch when a later answer replaces its own", async () => {
			cacheSession(before);
			const { answers } = holdFetches();
			const changes = startBoth();
			changes.answerAddition(added);
			await vi.waitFor(() => expect(answers).toHaveLength(1));
			await changes.answerEdit(both);
			await vi.waitFor(() => expect(answers).toHaveLength(2));

			answers[0]?.(added);
			await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(1));
			await new Promise((resolve) => setTimeout(resolve));
			expect(changes.isAdditionSettled()).toBe(false);
			answers[1]?.(both);
			await changes.additionSaved;

			expect(cached(SESSION)).toEqual(both);
			expect(cached(CURRENT)).toEqual(both);
		});

		it("marks a finished session's records stale", async () => {
			const finished = finishedSession({ id: "set-1" });
			cacheSession(finished, createWorkoutSession({ id: "session-3" }));
			serve(finished);
			const other = savePositionChange(queryClient, async () => finished);

			await saveWorkoutChange(queryClient, async () => finished);
			await other;

			expect(staleKeys()).toEqual(RECORD_KEYS);
		});
	});

	describe.each([
		{
			change: "deleting a set",
			save: (
				request: () => Promise<WorkoutResult>,
				owner: WorkoutOwner = { type: "session", id: "session-1" },
			) => saveDeletion(queryClient, owner, "set-2", request),
			before: [{ id: "set-1" }, { id: "set-2" }],
			after: [{ id: "set-1" }],
		},
		{
			change: "restoring a set",
			save: (request: () => Promise<WorkoutResult>, _owner?: WorkoutOwner) =>
				savePositionChange(queryClient, request),
			before: [{ id: "set-1" }],
			after: [{ id: "set-1" }, { id: "set-2" }],
		},
		{
			change: "reordering sets",
			save: (request: () => Promise<WorkoutResult>, _owner?: WorkoutOwner) =>
				savePositionChange(queryClient, request),
			before: [{ id: "set-1" }, { id: "set-2" }],
			after: [{ id: "set-2" }, { id: "set-1" }],
		},
	])("$change", ({ change, save, before, after }) => {
		it("updates every copy of an unfinished session and refreshes nothing", async () => {
			const fetchMock = serve(session());
			cacheSession(session(...before));
			const saved = session(...after);

			await expect(save(async () => saved)).resolves.toEqual(saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("updates a finished session and marks what depends on records stale", async () => {
			const fetchMock = serve(session());
			cacheSession(
				finishedSession(...before),
				createWorkoutSession({ id: "session-3" }),
			);
			const saved = finishedSession(...after);

			await save(async () => saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual(RECORD_KEYS);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("updates a routine day and marks only the scheduled workouts stale", async () => {
			const fetchMock = serve(routineDay());
			queryClient.setQueryData(DAY, routineDay(...before));
			const saved = routineDay(...after);

			await save(async () => saved, {
				type: "routineDay",
				id: "routine-day-1",
			});

			expect(cached(DAY)).toEqual(saved);
			expect(staleKeys()).toEqual([SCHEDULED]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("changes nothing when it fails", async () => {
			const unchanged = finishedSession(...before);
			const fetchMock = serve(unchanged);
			cacheSession(unchanged);

			await expect(
				save(async () => {
					throw new Error("Failed to save");
				}),
			).rejects.toThrow("Failed to save");

			expect(cached(SESSION)).toEqual(unchanged);
			expect(staleKeys()).toEqual([]);
			if (change !== "deleting a set") {
				expect(fetchMock).not.toHaveBeenCalled();
			}
		});

		describe("while a set edit is being saved", () => {
			const edited = session(
				...after.map((set) => (set.id === "set-1" ? { ...set, reps: 6 } : set)),
			);

			afterEach(() => {
				vi.useRealTimers();
			});

			/** Answers the change, with the edit it overlapped still in flight. */
			function saveDuringEdit(answer: WorkoutResult = session(...after)) {
				const edit = Promise.withResolvers<WorkoutResult>();
				const editSaved = saveSetEdit(
					queryClient,
					{ id: "set-1", reps: 6 },
					() => edit.promise,
				);
				let settled = false;
				const saved = save(
					async () => answer,
					"routineId" in answer
						? { type: "routineDay", id: "routine-day-1" }
						: { type: "session", id: "session-1" },
				).then(() => {
					settled = true;
				});
				return {
					saved,
					isSettled: () => settled,
					answerEdit: async () => {
						edit.resolve(edited);
						await editSaved;
					},
				};
			}

			it("stays pending until the refetched workout is cached", async () => {
				cacheSession(session(...before));
				const { fetchMock, answers } = holdFetches();
				const change = saveDuringEdit();
				await vi.waitFor(() => expect(answers).toHaveLength(1));
				await change.answerEdit();
				await vi.waitFor(() => expect(answers).toHaveLength(2));

				answers[0]?.(session(...before));
				await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(1));
				await new Promise((resolve) => setTimeout(resolve));
				expect(change.isSettled()).toBe(false);
				answers[1]?.(edited);
				await change.saved;

				expect(cached(SESSION)).toEqual(edited);
				expect(cached(CURRENT)).toEqual(edited);
				expect(cached(LOGS)).toEqual([otherSession, edited]);
				expect(staleKeys()).toEqual([]);
				expect(new Set(fetchMock.mock.calls.flat())).toEqual(
					new Set(["/api/sessions/session-1"]),
				);
			});

			it("doesn't wait for its own refetch once a newer one is cached", async () => {
				cacheSession(session(...before));
				const { answers } = holdFetches();
				const change = saveDuringEdit();
				await vi.waitFor(() => expect(answers).toHaveLength(1));
				await change.answerEdit();
				await vi.waitFor(() => expect(answers).toHaveLength(2));

				answers[1]?.(edited);
				await change.saved;

				expect(cached(SESSION)).toEqual(edited);
			});

			it("stays pending while the workout can't be refetched, even if a query is cancelled", async () => {
				vi.useFakeTimers();
				cacheSession(session(...before));
				const unsubscribe = new QueryObserver(queryClient, {
					queryKey: CURRENT,
					queryFn: () => new Promise<WorkoutResult>(() => {}),
					staleTime: Number.POSITIVE_INFINITY,
				}).subscribe(() => {});
				vi.stubGlobal("fetch", mockJsonError("Unavailable", { status: 503 }));
				const change = saveDuringEdit();
				await change.answerEdit();
				await vi.advanceTimersByTimeAsync(5000);
				expect(queryClient.isFetching({ queryKey: CURRENT })).toBe(1);

				await queryClient.cancelQueries({ queryKey: CURRENT });
				await vi.advanceTimersByTimeAsync(0);
				expect(change.isSettled()).toBe(false);

				unsubscribe();
				serve(edited);
				await vi.advanceTimersByTimeAsync(5000);

				expect(change.isSettled()).toBe(true);
				expect(cached(SESSION)).toEqual(edited);
				expect(cached(CURRENT)).toEqual(edited);
			});

			it("stops waiting once a later change has cached the whole workout", async () => {
				vi.useFakeTimers();
				cacheSession(session(...before));
				vi.stubGlobal("fetch", mockJsonError("Unavailable", { status: 503 }));
				const change = saveDuringEdit();
				await change.answerEdit();
				await vi.advanceTimersByTimeAsync(0);
				expect(change.isSettled()).toBe(false);

				await saveWorkoutChange(queryClient, async () => edited);
				await vi.advanceTimersByTimeAsync(5000);

				expect(change.isSettled()).toBe(true);
				expect(cached(CURRENT)).toEqual(edited);
			});

			it.each([
				{ workout: "session", answer: session(...after), status: 404 },
				{ workout: "routine day", answer: routineDay(...after), status: 404 },
				{ workout: "session", answer: session(...after), status: 401 },
			])(
				"stops waiting for a $workout the server answers with $status",
				async ({ answer, status }) => {
					vi.useFakeTimers();
					const fetchMock = mockJsonError("Not available", { status });
					vi.stubGlobal("fetch", fetchMock);
					const change = saveDuringEdit(answer);

					await vi.advanceTimersByTimeAsync(5000);

					expect(change.isSettled()).toBe(true);
					expect(fetchMock).toHaveBeenCalledOnce();
				},
			);
		});
	});

	describe("a deletion that overlapped another change", () => {
		it.each([
			{ name: "a set", id: "set-2", left: [["set-1"], ["set-3"]] },
			{
				name: "the only set of its group",
				id: "set-3",
				left: [["set-1", "set-2"]],
			},
			{ name: "a set group", id: "set-group-1", left: [["set-3"]] },
		])("removes $name before the refetch is answered", async ({ id, left }) => {
			const workout = createWorkoutSession({
				setGroups: [
					{ id: "set-group-1", sets: [{ id: "set-1" }, { id: "set-2" }] },
					{ id: "set-group-3", sets: [{ id: "set-3" }] },
				],
			});
			cacheSession(workout);
			const { answers } = holdFetches();
			void saveWorkoutChange(queryClient, () => new Promise(() => {}));

			void saveDeletion(
				queryClient,
				{ type: "session", id: "session-1" },
				id,
				async () => workout,
			);
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			for (const key of [SESSION, CURRENT]) {
				expect(
					queryClient
						.getQueryData<WorkoutSession>(key)
						?.setGroups.map(({ sets }) => sets.map((set) => set.id)),
				).toEqual(left);
			}
		});
	});

	describe("a deletion whose response may have been lost", () => {
		const sessionOwner = { type: "session", id: "session-1" } as const;
		const dayOwner = { type: "routineDay", id: "routine-day-1" } as const;
		const lost = () => Promise.reject(new TypeError("Failed to fetch"));
		const notFound = (message: string) =>
			Promise.reject(new RequestError(message, 404));

		it.each([
			{
				name: "a set after a lost response",
				id: "set-2",
				request: lost,
			},
			{
				name: "a set after a 404",
				id: "set-2",
				request: () => notFound("Set not found"),
			},
			{
				name: "a set group after a lost response",
				id: "set-group-1",
				request: lost,
			},
			{
				name: "a set group after a 404",
				id: "set-group-1",
				request: () => notFound("Set group not found"),
			},
		])(
			"removes $name and calls onDeleted once the refetch confirms it is gone",
			async ({ id, request }) => {
				cacheSession(finishedSession({ id: "set-1" }, { id: "set-2" }));
				const saved =
					id === "set-group-1"
						? createWorkoutSession({ endTime: FINISHED, setGroups: [] })
						: finishedSession({ id: "set-1" });
				const fetchMock = serve(saved);
				const onDeleted = vi.fn();

				await expect(
					saveDeletion(queryClient, sessionOwner, id, request, onDeleted),
				).resolves.toEqual(saved);

				expect(onDeleted).toHaveBeenCalledOnce();
				expect(cached(SESSION)).toEqual(saved);
				expect(cached(CURRENT)).toBeNull();
				expect(cached(LOGS)).toEqual([otherSession, saved]);
				expect(staleKeys()).toEqual([...RECORD_KEYS, CURRENT]);
				expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
					"/api/sessions/session-1",
				);
			},
		);

		it("reconciles a routine day set group deletion after a lost response", async () => {
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			const saved = createRoutineDayDetail({ setGroups: [] });
			const fetchMock = serve(saved);
			const onDeleted = vi.fn();

			await expect(
				saveDeletion(queryClient, dayOwner, "set-group-1", lost, onDeleted),
			).resolves.toEqual(saved);

			expect(onDeleted).toHaveBeenCalledOnce();
			expect(cached(DAY)).toEqual(saved);
			expect(staleKeys()).toEqual([SCHEDULED]);
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				"/api/routine-days/routine-day-1",
			);
		});

		it("rejects without calling onDeleted when the refetch shows the item is still there", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			cacheSession(before);
			serve(before);
			const onDeleted = vi.fn();

			await expect(
				saveDeletion(queryClient, sessionOwner, "set-2", lost, onDeleted),
			).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(cached(SESSION)).toEqual(before);
			expect(cached(CURRENT)).toEqual(before);
			expect(staleKeys()).toEqual([]);
		});

		it.each([400, 401, 403])(
			"rejects a %i failure immediately without refetching",
			async (status) => {
				const before = finishedSession({ id: "set-1" }, { id: "set-2" });
				cacheSession(before);
				const fetchMock = serve(finishedSession({ id: "set-1" }));
				const onDeleted = vi.fn();

				await expect(
					saveDeletion(
						queryClient,
						sessionOwner,
						"set-2",
						() => Promise.reject(new RequestError("Refused", status)),
						onDeleted,
					),
				).rejects.toThrow("Refused");

				expect(onDeleted).not.toHaveBeenCalled();
				expect(fetchMock).not.toHaveBeenCalled();
				expect(cached(SESSION)).toEqual(before);
				expect(staleKeys()).toEqual([]);
			},
		);

		it("rejects and marks copies stale when the refetch also fails", async () => {
			const before = finishedSession({ id: "set-1" }, { id: "set-2" });
			cacheSession(before);
			vi.stubGlobal("fetch", () =>
				Promise.reject(new TypeError("Still offline")),
			);
			const onDeleted = vi.fn();

			await expect(
				saveDeletion(queryClient, sessionOwner, "set-2", lost, onDeleted),
			).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(cached(SESSION)).toEqual(before);
			expect(staleKeys()).toEqual([...RECORD_KEYS, SESSION, CURRENT, LOGS]);
		});

		it("rejects without calling onDeleted when the whole workout is gone", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			cacheSession(before);
			vi.stubGlobal(
				"fetch",
				mockJsonError("Session not found", { status: 404 }),
			);
			const onDeleted = vi.fn();

			await expect(
				saveDeletion(
					queryClient,
					sessionOwner,
					"set-2",
					() => notFound("Set not found"),
					onDeleted,
				),
			).rejects.toThrow("Set not found");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(staleKeys()).toEqual([SESSION, CURRENT, LOGS]);
		});

		it("calls onDeleted before waiting for an overlapping edit's refetch", async () => {
			cacheSession(session({ id: "set-1" }, { id: "set-2" }));
			const { answers } = holdFetches();
			const edit = Promise.withResolvers<WorkoutResult>();
			const editSaved = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => edit.promise,
			);
			const onDeleted = vi.fn();

			let settled = false;
			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			).then(() => {
				settled = true;
			});

			await vi.waitFor(() => expect(answers).toHaveLength(1));
			answers[0]?.(session({ id: "set-1" }));
			await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
			expect(settled).toBe(false);
			expect(cached(SESSION)).toEqual(session({ id: "set-1" }));

			const both = session({ id: "set-1", reps: 6 });
			edit.resolve(both);
			await editSaved;
			await vi.waitFor(() => expect(answers).toHaveLength(3));
			answers[1]?.(both);
			answers[2]?.(both);
			await deletion;

			expect(cached(SESSION)).toEqual(both);
			expect(cached(CURRENT)).toEqual(both);
		});

		it("doesn't overwrite a newer change that finished during reconciliation", async () => {
			cacheSession(session({ id: "set-1" }, { id: "set-2" }));
			const { answers } = holdFetches();
			const onDeleted = vi.fn();

			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			const newer = session({ id: "set-1", reps: 10 });
			await saveWorkoutChange(queryClient, async () => newer);
			answers[0]?.(session({ id: "set-1" }));
			await deletion;

			expect(onDeleted).toHaveBeenCalledOnce();
			expect(cached(SESSION)).toEqual(newer);
			expect(cached(CURRENT)).toEqual(newer);
		});

		it("skips marking copies and dependents stale when a failed reconciliation was superseded", async () => {
			cacheSession(finishedSession({ id: "set-1" }, { id: "set-2" }));
			const failedFetch = Promise.withResolvers<Response>();
			const fetchMock = vi.fn(() => failedFetch.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

			const newer = session({ id: "set-1" }, { id: "set-2" });
			await saveWorkoutChange(queryClient, async () => newer);
			failedFetch.reject(new TypeError("Still offline"));

			await expect(deletion).rejects.toThrow("Failed to fetch");
			expect(onDeleted).not.toHaveBeenCalled();
			expect(staleKeys()).toEqual([]);
			expect(cached(SESSION)).toEqual(newer);
		});

		it("does not displace an in-flight refetch when a delete genuinely fails", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const added = session({ id: "set-1" }, { id: "set-2" }, { id: "set-3" });
			cacheSession(before);
			const { answers } = holdFetches();

			await expect(
				saveAddedExercise(queryClient, sessionOwner, lost),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			const deletion = saveDeletion(queryClient, sessionOwner, "set-2", () =>
				Promise.reject(new RequestError("Server exploded", 500)),
			);
			await vi.waitFor(() => expect(answers).toHaveLength(2));

			// Genuine failure probe returns workout with set-2 still present.
			answers[1]?.(before);
			await expect(deletion).rejects.toThrow("Server exploded");

			// Original in-flight refetch must still write the added exercise.
			answers[0]?.(added);
			await vi.waitFor(() => expect(cached(SESSION)).toEqual(added));
			expect(cached(CURRENT)).toEqual(added);
		});

		it("does not drop a confirmed deletion when a concurrent delete fails genuinely", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const after = session({ id: "set-1" });
			cacheSession(before);
			const { answers } = holdFetches();
			const onDeleted = vi.fn();

			const setDeletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			const groupDeletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-group-1",
				() => Promise.reject(new RequestError("Server exploded", 500)),
			);
			await vi.waitFor(() => expect(answers).toHaveLength(2));

			answers[1]?.(before);
			await expect(groupDeletion).rejects.toThrow("Server exploded");

			answers[0]?.(after);
			await expect(setDeletion).resolves.toEqual(after);

			expect(onDeleted).toHaveBeenCalledOnce();
			expect(cached(SESSION)).toEqual(after);
			expect(cached(CURRENT)).toEqual(after);
			expect(staleKeys()).toEqual([]);
		});

		it("does not leave an in-flight refetch blocked on a 401/403 delete probe", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const added = session({ id: "set-1" }, { id: "set-2" }, { id: "set-3" });
			cacheSession(before);
			const fetchMock = vi.fn<typeof fetch>();
			const refetchAnswer = Promise.withResolvers<Response>();
			fetchMock
				.mockReturnValueOnce(refetchAnswer.promise)
				.mockResolvedValueOnce(
					Response.json({ error: "Unauthorized" }, { status: 401 }),
				);
			vi.stubGlobal("fetch", fetchMock);

			await expect(
				saveAddedExercise(queryClient, sessionOwner, lost),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			await expect(
				saveDeletion(queryClient, sessionOwner, "set-2", lost),
			).rejects.toThrow("Failed to fetch");

			refetchAnswer.resolve(Response.json(added));
			await vi.waitFor(() => expect(cached(SESSION)).toEqual(added));
			expect(cached(CURRENT)).toEqual(added);
		});

		it("removes the item and waits for refetch when a partial routine day edit runs during reconciliation", async () => {
			const before = routineDay({ id: "set-1" }, { id: "set-2" });
			const renamed = createRoutineDay({
				id: "routine-day-1",
				description: "Renamed Day",
			});
			const finalDay = {
				...routineDay({ id: "set-1" }),
				description: "Renamed Day",
			};
			queryClient.setQueryData(DAY, before);
			const { answers } = holdFetches();
			const onDeleted = vi.fn();

			let settled = false;
			const deletion = saveDeletion(
				queryClient,
				dayOwner,
				"set-2",
				lost,
				onDeleted,
			).then(() => {
				settled = true;
			});
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			await saveRoutineDay(queryClient, async () => renamed);
			expect(cached(DAY)).toEqual({ ...before, ...renamed });

			answers[0]?.(routineDay({ id: "set-1" }));
			await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
			expect(settled).toBe(false);
			expect(cached(DAY)).toEqual({
				...routineDay({ id: "set-1" }),
				...renamed,
			});

			await vi.waitFor(() => expect(answers).toHaveLength(2));
			answers[1]?.(finalDay);
			await deletion;

			expect(cached(DAY)).toEqual(finalDay);
		});

		it("removes the item and waits for refetch when a failed add starts a refetch during reconciliation", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const finalSession = session({ id: "set-1" }, { id: "set-3" });
			cacheSession(before);
			const { answers } = holdFetches();
			const onDeleted = vi.fn();

			let settled = false;
			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			).then(() => {
				settled = true;
			});
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			await expect(
				saveAddedExercise(queryClient, sessionOwner, lost),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(answers).toHaveLength(2));

			answers[0]?.(session({ id: "set-1" }));
			await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
			expect(settled).toBe(false);
			expect(cached(SESSION)).toEqual(session({ id: "set-1" }));

			await vi.waitFor(() => expect(answers).toHaveLength(3));
			answers[2]?.(finalSession);
			await deletion;

			expect(cached(SESSION)).toEqual(finalSession);
			expect(cached(CURRENT)).toEqual(finalSession);
		});

		it("marks the routine day stale when a non-overlapped routine day edit runs during a failing probe", async () => {
			const before = routineDay({ id: "set-1" }, { id: "set-2" });
			const renamed = createRoutineDay({
				id: "routine-day-1",
				description: "Renamed Day",
			});
			queryClient.setQueryData(DAY, before);
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi.fn(() => probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			const deletion = saveDeletion(
				queryClient,
				dayOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

			await saveRoutineDay(queryClient, async () => renamed);
			expect(cached(DAY)).toEqual({ ...before, ...renamed });
			expect(staleKeys()).not.toContainEqual(DAY);
			// Mark scheduled workouts fresh again to verify the failing probe invalidates them too.
			queryClient.setQueryData(SCHEDULED, []);

			probeAnswer.reject(new TypeError("Still offline"));
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(cached(DAY)).toEqual({ ...before, ...renamed });
			expect(staleKeys()).toContainEqual(DAY);
			expect(staleKeys()).toContainEqual(SCHEDULED);
		});

		it("marks copies and dependents stale when an earlier refetch finishes during a failing probe", async () => {
			const before = finishedSession({ id: "set-1" }, { id: "set-2" });
			const preDelete = finishedSession(
				{ id: "set-1" },
				{ id: "set-2" },
				{ id: "set-3" },
			);
			cacheSession(before, createWorkoutSession({ id: "session-3" }));
			const refetchAnswer = Promise.withResolvers<Response>();
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi
				.fn<typeof fetch>()
				.mockReturnValueOnce(refetchAnswer.promise)
				.mockReturnValueOnce(probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			await expect(
				saveAddedExercise(queryClient, sessionOwner, lost),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

			refetchAnswer.resolve(Response.json(preDelete));
			await vi.waitFor(() => expect(cached(SESSION)).toEqual(preDelete));
			for (const key of RECORD_KEYS) {
				queryClient.setQueryData(key, []);
			}
			expect(staleKeys()).toEqual([]);

			probeAnswer.reject(new TypeError("Still offline"));
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(cached(SESSION)).toEqual(preDelete);
			expect(staleKeys()).toEqual([...RECORD_KEYS, SESSION, CURRENT, LOGS]);
		});

		it("marks copies and dependents stale when a concurrent probe writes during a failing probe", async () => {
			const before = finishedSession(
				{ id: "set-1" },
				{ id: "set-2" },
				{ id: "set-3" },
			);
			const afterOtherDelete = finishedSession(
				{ id: "set-2" },
				{ id: "set-3" },
			);
			cacheSession(before, createWorkoutSession({ id: "session-3" }));
			const otherProbe = Promise.withResolvers<Response>();
			const failingProbe = Promise.withResolvers<Response>();
			const fetchMock = vi
				.fn<typeof fetch>()
				.mockReturnValueOnce(otherProbe.promise)
				.mockReturnValueOnce(failingProbe.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			const otherDeletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-1",
				lost,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

			otherProbe.resolve(Response.json(afterOtherDelete));
			await expect(otherDeletion).resolves.toEqual(afterOtherDelete);
			for (const key of RECORD_KEYS) {
				queryClient.setQueryData(key, []);
			}
			expect(staleKeys()).toEqual([]);

			failingProbe.reject(new TypeError("Still offline"));
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(cached(SESSION)).toEqual(afterOtherDelete);
			expect(staleKeys()).toEqual([...RECORD_KEYS, SESSION, CURRENT, LOGS]);
		});

		it("invalidates session copies when a probe returns 404/null after an earlier edit", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const edited = session({ id: "set-1", reps: 10 }, { id: "set-2" });
			cacheSession(before);
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi.fn(() => probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			const deletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

			await saveWorkoutChange(queryClient, async () => edited);
			expect(staleKeys()).toEqual([]);

			probeAnswer.resolve(
				Response.json({ error: "Session not found" }, { status: 404 }),
			);
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(staleKeys()).toEqual([SESSION, CURRENT, LOGS]);
		});

		it("invalidates routine day copies when a probe throws 404 after an earlier edit", async () => {
			const before = routineDay({ id: "set-1" }, { id: "set-2" });
			const renamed = createRoutineDay({
				id: "routine-day-1",
				description: "Renamed Day",
			});
			queryClient.setQueryData(DAY, before);
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi.fn(() => probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			const deletion = saveDeletion(
				queryClient,
				dayOwner,
				"set-2",
				lost,
				onDeleted,
			);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

			await saveRoutineDay(queryClient, async () => renamed);
			expect(staleKeys()).not.toContainEqual(DAY);

			probeAnswer.resolve(
				Response.json({ error: "Routine day not found" }, { status: 404 }),
			);
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(onDeleted).not.toHaveBeenCalled();
			expect(staleKeys()).toContainEqual(DAY);
		});

		it("does not invalidate a locally deleted routine day when an in-flight probe gets 404", async () => {
			queryClient.setQueryData(
				DAY,
				routineDay({ id: "set-1" }, { id: "set-2" }),
			);
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi.fn(() => probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);

			const deletion = saveDeletion(queryClient, dayOwner, "set-2", lost);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

			await saveRoutineDayDeletion(queryClient, "routine-day-1", async () => ({
				success: true,
			}));
			probeAnswer.resolve(
				Response.json({ error: "Routine day not found" }, { status: 404 }),
			);
			await expect(deletion).rejects.toThrow("Failed to fetch");

			expect(cached(DAY)).toBeNull();
			expect(staleKeys()).not.toContainEqual(DAY);
		});

		it("drops an older in-flight refetch when a probe learns the workout is missing", async () => {
			const before = session({ id: "set-1" }, { id: "set-2" });
			const stale200 = session(
				{ id: "set-1" },
				{ id: "set-2" },
				{ id: "set-3" },
			);
			cacheSession(before);
			const refetchAnswer = Promise.withResolvers<Response>();
			const probeAnswer = Promise.withResolvers<Response>();
			const fetchMock = vi
				.fn<typeof fetch>()
				.mockReturnValueOnce(refetchAnswer.promise)
				.mockReturnValueOnce(probeAnswer.promise);
			vi.stubGlobal("fetch", fetchMock);

			await expect(
				saveAddedExercise(queryClient, sessionOwner, lost),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			const deletion = saveDeletion(queryClient, sessionOwner, "set-2", lost);
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

			probeAnswer.resolve(
				Response.json({ error: "Session not found" }, { status: 404 }),
			);
			await expect(deletion).rejects.toThrow("Failed to fetch");
			expect(staleKeys()).toEqual([SESSION, CURRENT, LOGS]);

			refetchAnswer.resolve(Response.json(stale200));
			await new Promise((resolve) => setTimeout(resolve));

			expect(cached(SESSION)).toEqual(before);
			expect(staleKeys()).toEqual([SESSION, CURRENT, LOGS]);
		});

		it("waits for an active refetchUntilCurrent backoff when a superseded probe settles", async () => {
			vi.useFakeTimers();
			onTestFinished(() => {
				vi.useRealTimers();
			});
			const before = session({ id: "set-1" }, { id: "set-2" });
			const emptySession = createWorkoutSession({ setGroups: [] });
			cacheSession(before);
			const probeAnswer = Promise.withResolvers<Response>();
			const firstRefetch = Promise.withResolvers<Response>();
			const secondRefetch = Promise.withResolvers<Response>();
			const fetchMock = vi
				.fn<typeof fetch>()
				.mockReturnValueOnce(probeAnswer.promise)
				.mockReturnValueOnce(firstRefetch.promise)
				.mockReturnValueOnce(secondRefetch.promise);
			vi.stubGlobal("fetch", fetchMock);
			const onDeleted = vi.fn();

			let setDeletionSettled = false;
			const setDeletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-2",
				lost,
				onDeleted,
			).then(() => {
				setDeletionSettled = true;
			});
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

			// Start an overlapped group deletion whose refetchUntilCurrent fails once
			// and sits in retry backoff with `refetches` empty and `set-2` stripped.
			const other = Promise.withResolvers<WorkoutResult>();
			void saveWorkoutChange(queryClient, () => other.promise);
			let groupDeletionSettled = false;
			const groupDeletion = saveDeletion(
				queryClient,
				sessionOwner,
				"set-group-1",
				async () => emptySession,
			).then(() => {
				groupDeletionSettled = true;
			});
			await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

			firstRefetch.resolve(
				Response.json({ error: "Unavailable" }, { status: 503 }),
			);
			await vi.advanceTimersByTimeAsync(100);
			expect(cached(SESSION)).toEqual(emptySession);
			expect(groupDeletionSettled).toBe(false);

			// Probe settles while refetchUntilCurrent is sleeping in retry backoff.
			probeAnswer.resolve(Response.json(session({ id: "set-1" })));
			await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
			await vi.advanceTimersByTimeAsync(100);

			expect(setDeletionSettled).toBe(false);
			expect(groupDeletionSettled).toBe(false);
			expect(fetchMock).toHaveBeenCalledTimes(3);

			secondRefetch.resolve(Response.json(emptySession));
			await Promise.all([setDeletion, groupDeletion]);

			expect(setDeletionSettled).toBe(true);
			expect(groupDeletionSettled).toBe(true);
			expect(cached(SESSION)).toEqual(emptySession);
		});
	});

	describe("findSavedSet", () => {
		const find = () =>
			findSavedSet(queryClient, { type: "session", id: "session-1" }, "set-2");

		it("takes the set and its group from the copy fetched last", () => {
			const latest = session({ id: "set-1" }, { id: "set-2", reps: 6 });
			const old = session({ id: "set-1" }, { id: "set-2", reps: 5 });
			queryClient.setQueryData(SESSION, old, { updatedAt: 1 });
			queryClient.setQueryData(CURRENT, old, { updatedAt: 2 });
			queryClient.setQueryData(LOGS, [otherSession, latest], { updatedAt: 3 });

			expect(find()).toEqual({
				set: latest.setGroups[0]?.sets[1],
				setGroup: latest.setGroups[0],
			});
		});

		it("finds nothing when the workout or the set isn't cached", () => {
			expect(find()).toBeUndefined();
			cacheSession(session({ id: "set-1" }));
			expect(find()).toBeUndefined();
		});
	});

	describe("a failed addition of an exercise", () => {
		const owner = { type: "session", id: "session-1" } as const;
		const lost = () => Promise.reject(new TypeError("Failed to fetch"));
		const addAndLose = (of: Parameters<typeof saveAddedExercise>[1] = owner) =>
			expect(saveAddedExercise(queryClient, of, lost)).rejects.toThrow(
				"Failed to fetch",
			);

		it("fails at once, then refetches only that unfinished session", async () => {
			const before = session({ id: "set-1" });
			cacheSession(before);
			const refetched = Promise.withResolvers<WorkoutResult>();
			const fetchMock = serve(() => refetched.promise);
			const saved = session({ id: "set-1" }, { id: "set-2" });

			await addAndLose();
			expect(cached(SESSION)).toEqual(before);
			refetched.resolve(saved);

			await vi.waitFor(() => expect(cached(SESSION)).toEqual(saved));
			expect(cached(CURRENT)).toEqual(saved);
			expect(cached(LOGS)).toEqual([otherSession, saved]);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				"/api/sessions/session-1",
			);
		});

		it.each([
			{
				name: "a finished session",
				load: () => cacheSession(finishedSession({ id: "set-1" })),
			},
			{ name: "a session that isn't cached", load: () => {} },
		])("marks what depends on records stale for $name", async ({ load }) => {
			load();
			serve(() => new Promise(() => {}));

			await addAndLose();

			expect(staleKeys()).toEqual(RECORD_KEYS);
		});

		it("refetches a routine day and marks only the scheduled workouts stale", async () => {
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			const saved = routineDay({ id: "set-1" }, { id: "set-2" });
			const fetchMock = serve(saved);

			await addAndLose({ type: "routineDay", id: "routine-day-1" });

			await vi.waitFor(() => expect(cached(DAY)).toEqual(saved));
			expect(staleKeys()).toEqual([SCHEDULED]);
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				"/api/routine-days/routine-day-1",
			);
		});

		it("keeps both changes when it overlapped a set edit", async () => {
			cacheSession(session({ id: "set-1" }));
			const both = session({ id: "set-1", reps: 6 }, { id: "set-2" });
			serve(both);
			const edit = Promise.withResolvers<WorkoutResult>();
			const edited = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => edit.promise,
			);

			await addAndLose();
			edit.resolve(session({ id: "set-1", reps: 6 }));
			await edited;

			await vi.waitFor(() => expect(cached(SESSION)).toEqual(both));
			expect(cached(CURRENT)).toEqual(both);
			expect(cached(LOGS)).toEqual([otherSession, both]);
		});
	});

	describe("starting or adding a session", () => {
		const started = session({ id: "set-1" });
		const add = (workout = started) =>
			saveNewSession(queryClient, async () => workout);

		beforeEach(() => {
			queryClient.setQueryData(LOGS, [otherSession]);
		});

		it.each([
			{ name: "no current session", current: null },
			{ name: "a current session that isn't loaded", current: undefined },
		])("opens it from the response with $name", async ({ current }) => {
			const fetchMock = serve(started);
			queryClient.setQueryData(CURRENT, current);

			await expect(add()).resolves.toEqual(started);

			expect(cached(SESSION)).toEqual(started);
			expect(cached(CURRENT)).toEqual(started);
			expect(staleKeys()).toEqual([CALENDAR, STATS, RECENT, SCHEDULED, LOGS]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("asks the server which session is current when another one is", async () => {
			const active = createWorkoutSession({ id: "session-3" });
			queryClient.setQueryData(CURRENT, active);

			await add();

			expect(cached(SESSION)).toEqual(started);
			expect(cached(CURRENT)).toEqual(active);
			expect(staleKeys()).toEqual([
				CALENDAR,
				STATS,
				RECENT,
				SCHEDULED,
				LOGS,
				CURRENT,
			]);
		});

		it("doesn't make a finished session the current one", async () => {
			queryClient.setQueryData(CURRENT, null);
			const finished = finishedSession({ id: "set-1" });

			await add(finished);

			expect(cached(SESSION)).toEqual(finished);
			expect(cached(CURRENT)).toBeNull();
			expect(staleKeys()).toEqual([CALENDAR, STATS, RECENT, SCHEDULED, LOGS]);
		});

		it("can't be hidden by a current session fetch that started before", async () => {
			queryClient.setQueryData(CURRENT, null);
			const answer = Promise.withResolvers<null>();
			const fetching = queryClient
				.fetchQuery({ queryKey: CURRENT, queryFn: () => answer.promise })
				.catch(() => {});

			await add();
			answer.resolve(null);
			await fetching;

			expect(cached(CURRENT)).toEqual(started);
		});

		it("keeps a newer copy that was fetched before the response arrived", async () => {
			const logged = session({ id: "set-1", completed: true });
			await saveNewSession(queryClient, async () => {
				queryClient.setQueryData(CURRENT, logged);
				return started;
			});

			expect(cached(SESSION)).toEqual(logged);
			expect(cached(CURRENT)).toEqual(logged);
		});

		it.each([
			{
				change: "finished",
				save: () =>
					saveFinishedSession(queryClient, async () =>
						finishedSession({ id: "set-1" }),
					),
				after: finishedSession({ id: "set-1" }),
			},
			{
				change: "deleted",
				save: () =>
					saveSessionDeletion(queryClient, "session-1", async () => ({
						success: true,
					})),
				after: null,
			},
		])(
			"doesn't bring back a session $change before the response arrived",
			async ({ save, after }) => {
				serve(finishedSession({ id: "set-1" }));
				await saveNewSession(queryClient, async () => {
					// As the regular check for a current session finds it.
					queryClient.setQueryData(CURRENT, started);
					await save();
					return started;
				});

				expect(cached(SESSION)).toEqual(after);
				expect(cached(CURRENT)).toBeNull();
			},
		);

		it("changes nothing when it fails", async () => {
			queryClient.setQueryData(CURRENT, null);

			await expect(
				saveNewSession(queryClient, async () => {
					throw new Error("Failed to create session");
				}),
			).rejects.toThrow("Failed to create session");

			expect(cached(SESSION)).toBeUndefined();
			expect(cached(CURRENT)).toBeNull();
			expect(staleKeys()).toEqual([]);
		});
	});

	/** Keeps `queryKey` on screen, answering its fetches with `queryFn`. */
	function show(queryKey: QueryKey, queryFn: () => Promise<unknown>) {
		onTestFinished(
			new QueryObserver(queryClient, {
				queryKey,
				queryFn,
				staleTime: Number.POSITIVE_INFINITY,
			}).subscribe(() => {}),
		);
	}

	const active = createWorkoutSession({ id: "session-3" });

	describe("editing a session's details", () => {
		it("updates an unfinished session and refreshes only Logs", async () => {
			const fetchMock = serve(session());
			cacheSession(session({ id: "set-1" }));
			const saved = { ...session({ id: "set-1" }), name: "Renamed" };

			await expect(
				saveSessionEdit(queryClient, async () => saved),
			).resolves.toEqual(saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(saved);
			expect(staleKeys()).toEqual([CALENDAR, LOGS]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("updates a finished session and refreshes what depends on records", async () => {
			cacheSession(finishedSession({ id: "set-1" }), active);
			const saved = { ...finishedSession({ id: "set-1" }), name: "Renamed" };

			await saveSessionEdit(queryClient, async () => saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toEqual(active);
			expect(staleKeys()).toEqual([CALENDAR, ...RECORD_KEYS, CURRENT, LOGS]);
		});

		it("treats a session that was given an end time as finished", async () => {
			cacheSession(session({ id: "set-1" }));
			const saved = finishedSession({ id: "set-1" });

			await saveSessionEdit(queryClient, async () => saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toBeNull();
			expect(staleKeys()).toEqual([CALENDAR, ...RECORD_KEYS, CURRENT, LOGS]);
		});

		it("keeps the new name when an earlier set edit is answered late", async () => {
			cacheSession(session({ id: "set-1" }));
			const edit = Promise.withResolvers<WorkoutResult>();
			const edited = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => edit.promise,
			);
			const renamed = {
				...session({ id: "set-1", reps: 6 }),
				name: "Renamed",
			};
			serve(renamed);

			await saveSessionEdit(queryClient, async () => renamed);
			edit.resolve(session({ id: "set-1", reps: 6 }));
			await edited;
			await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(2));

			expect(cached(SESSION)).toEqual(renamed);
			expect(cached(CURRENT)).toEqual(renamed);
		});
	});

	describe("saving a new profile body weight", () => {
		it("keeps the workout's new body weight when an earlier set edit is answered late", async () => {
			cacheSession(session({ id: "set-1" }));
			const edit = Promise.withResolvers<WorkoutResult>();
			const edited = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => edit.promise,
			);
			const filled: WorkoutSession = {
				...session({ id: "set-1", reps: 6 }),
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			};
			serve(filled);

			await saveProfileBodyWeight(queryClient, async () => {});
			// Read before the profile was saved, so without the body weight.
			edit.resolve(session({ id: "set-1", reps: 6 }));
			await edited;

			await vi.waitFor(() => {
				expect(cached(SESSION)).toEqual(filled);
				expect(cached(CURRENT)).toEqual(filled);
			});
			expect(fetch).toHaveBeenCalledTimes(2);
		});

		it("fetches nothing without a workout in progress", async () => {
			const fetchMock = serve(session());
			queryClient.setQueryData(CURRENT, null);

			await saveProfileBodyWeight(queryClient, async () => {});

			expect(fetchMock).not.toHaveBeenCalled();
		});
	});

	describe("finishing a workout", () => {
		it("is noticed by the next set change if its own response was lost", async () => {
			cacheSession(session({ id: "set-1" }));
			const saved = finishedSession({ id: "set-1", reps: 6 });

			await saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				async () => saved,
			);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toBeNull();
			// Another session may be the current one.
			expect(staleKeys()).toContainEqual(CURRENT);
		});

		it("ends the current session, and refreshes records and routines", async () => {
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			cacheSession(session({ id: "set-1" }));
			const saved = finishedSession({ id: "set-1" });

			await expect(
				saveFinishedSession(queryClient, async () => saved),
			).resolves.toEqual(saved);

			expect(cached(SESSION)).toEqual(saved);
			expect(cached(CURRENT)).toBeNull();
			expect(staleKeys()).toEqual([
				CALENDAR,
				DAY_SEARCH,
				ROUTINES,
				...RECORD_KEYS,
				DAY,
				CURRENT,
				LOGS,
			]);
		});

		it("ends the current session at once, even if a set edit is still in flight", async () => {
			cacheSession(session({ id: "set-1" }));
			serve(() => new Promise(() => {}));
			void saveWorkoutChange(queryClient, () => new Promise(() => {}));

			void saveFinishedSession(queryClient, async () =>
				finishedSession({ id: "set-1" }),
			);

			await vi.waitFor(() => expect(cached(CURRENT)).toBeNull());
			expect(cached(SESSION)).toEqual(finishedSession({ id: "set-1" }));
		});
	});

	describe("deleting a session", () => {
		const remove = () =>
			saveSessionDeletion(queryClient, "session-1", async () => ({
				success: true,
			}));

		it("drops it from the cache and refreshes Logs and records", async () => {
			const fetchMock = serve(session());
			cacheSession(session({ id: "set-1" }));

			await expect(remove()).resolves.toEqual({ success: true });

			expect(cached(SESSION)).toBeNull();
			expect(cached(CURRENT)).toBeNull();
			expect(cached(LOGS)).toEqual([otherSession]);
			expect(cached(CALENDAR)).toEqual([]);
			expect(staleKeys()).toEqual([CALENDAR, ...RECORD_KEYS, CURRENT, LOGS]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("doesn't fetch the session for a dialog that still shows it", async () => {
			cacheSession(finishedSession({ id: "set-1" }), active);
			const fetchSession = vi.fn(async () => null);
			show(SESSION, fetchSession);

			await remove();

			expect(cached(SESSION)).toBeNull();
			expect(fetchSession).not.toHaveBeenCalled();
		});

		it("changes nothing when it fails and the session is still on the server", async () => {
			const before = finishedSession({ id: "set-1" });
			cacheSession(before);
			const fetchMock = serve(before);

			await expect(
				saveSessionDeletion(queryClient, "session-1", async () => {
					throw new Error("Failed to delete session");
				}),
			).rejects.toThrow("Failed to delete session");

			expect(cached(SESSION)).toEqual(before);
			expect(cached(CURRENT)).toEqual(before);
			expect(cached(LOGS)).toEqual([otherSession, before]);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				"/api/sessions/session-1",
			);
		});

		it.each([
			{
				name: "a lost response",
				request: () => Promise.reject(new TypeError("Failed to fetch")),
			},
			{
				name: "a 404",
				request: () =>
					Promise.reject(new RequestError("Session not found", 404)),
			},
		])(
			"removes the session when $name leaves it missing on the server",
			async ({ request }) => {
				cacheSession(finishedSession({ id: "set-1" }));
				const fetchMock = mockJsonError("Session not found", { status: 404 });
				vi.stubGlobal("fetch", fetchMock);

				await expect(
					saveSessionDeletion(queryClient, "session-1", request),
				).resolves.toEqual({ success: true });

				expect(cached(SESSION)).toBeNull();
				expect(cached(CURRENT)).toBeNull();
				expect(cached(LOGS)).toEqual([otherSession]);
				expect(cached(CALENDAR)).toEqual([]);
				expect(staleKeys()).toEqual([CALENDAR, ...RECORD_KEYS, CURRENT, LOGS]);
				expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
					"/api/sessions/session-1",
				);
			},
		);

		it("rejects and marks session queries stale when checking a lost delete also fails", async () => {
			const before = finishedSession({ id: "set-1" });
			cacheSession(before);
			vi.stubGlobal("fetch", () =>
				Promise.reject(new TypeError("Still offline")),
			);

			await expect(
				saveSessionDeletion(queryClient, "session-1", () =>
					Promise.reject(new TypeError("Failed to fetch")),
				),
			).rejects.toThrow("Failed to fetch");

			expect(cached(SESSION)).toEqual(before);
			expect(cached(CURRENT)).toEqual(before);
			expect(cached(LOGS)).toEqual([otherSession, before]);
			expect(staleKeys()).toEqual([
				CALENDAR,
				...RECORD_KEYS,
				SESSION,
				CURRENT,
				LOGS,
			]);
		});

		it.each([400, 401, 403])(
			"rejects a %i session delete failure immediately without refetching",
			async (status) => {
				const before = finishedSession({ id: "set-1" });
				cacheSession(before);
				const fetchMock = mockJsonError("Session not found", { status: 404 });
				vi.stubGlobal("fetch", fetchMock);

				await expect(
					saveSessionDeletion(queryClient, "session-1", () =>
						Promise.reject(new RequestError("Refused", status)),
					),
				).rejects.toThrow("Refused");

				expect(fetchMock).not.toHaveBeenCalled();
				expect(cached(SESSION)).toEqual(before);
				expect(staleKeys()).toEqual([]);
			},
		);

		it("ends the wait of a set deletion that can't be refetched", async () => {
			vi.useFakeTimers();
			onTestFinished(() => {
				vi.useRealTimers();
			});
			cacheSession(session({ id: "set-1" }, { id: "set-2" }));
			const fetchMock = mockJsonError("Unavailable", { status: 503 });
			vi.stubGlobal("fetch", fetchMock);
			const other = Promise.withResolvers<WorkoutResult>();
			const edited = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => other.promise,
			);
			let settled = false;
			void saveDeletion(
				queryClient,
				{ type: "session", id: "session-1" },
				"set-2",
				async () => session({ id: "set-1" }),
			).then(() => {
				settled = true;
			});
			other.resolve(session({ id: "set-1", reps: 6 }));
			await edited;
			await vi.advanceTimersByTimeAsync(3000);
			expect(settled).toBe(false);
			fetchMock.mockClear();

			await remove();
			await vi.advanceTimersByTimeAsync(10_000);

			expect(settled).toBe(true);
			expect(fetchMock).not.toHaveBeenCalled();
		});
	});

	describe.each([
		{
			change: "finished",
			save: () =>
				saveFinishedSession(queryClient, async () =>
					finishedSession({ id: "set-1" }),
				),
			after: finishedSession({ id: "set-1" }),
			logs: [otherSession, finishedSession({ id: "set-1" })],
		},
		{
			change: "deleted",
			save: () =>
				saveSessionDeletion(queryClient, "session-1", async () => ({
					success: true,
				})),
			after: null,
			logs: [otherSession],
		},
	])("a session that was $change", ({ change, save, after, logs }) => {
		const unfinished = session({ id: "set-1" });

		it.each([
			{
				late: "a set edit",
				send: (request: () => Promise<WorkoutResult>) =>
					saveSetEdit(queryClient, { id: "set-1", reps: 5 }, request),
			},
			{
				late: "a set group change",
				send: (request: () => Promise<WorkoutResult>) =>
					saveWorkoutChange(queryClient, request),
			},
			{
				late: "a set deletion",
				send: (request: () => Promise<WorkoutResult>) =>
					saveDeletion(
						queryClient,
						{ type: "session", id: "session-1" },
						"set-2",
						request,
					),
			},
			{
				late: "a reorder",
				send: (request: () => Promise<WorkoutResult>) =>
					savePositionChange(queryClient, request),
			},
		])("isn't brought back by $late answered late", async ({ send }) => {
			cacheSession(unfinished);
			const fetchMock = serve(finishedSession({ id: "set-1" }));
			const answer = Promise.withResolvers<WorkoutResult>();
			const late = send(() => answer.promise);

			await save();
			answer.resolve(unfinished);
			await late;
			await vi.waitFor(() => expect(cached(SESSION)).toEqual(after));

			expect(cached(CURRENT)).toBeNull();
			expect(cached(LOGS)).toEqual(logs);
			if (change === "deleted") expect(fetchMock).not.toHaveBeenCalled();
		});

		it("isn't brought back by a refetch that started before", async () => {
			cacheSession(unfinished);
			const { answers } = holdFetches();
			const lost = () => Promise.reject(new TypeError("Failed to fetch"));
			await expect(
				saveAddedExercise(
					queryClient,
					{ type: "session", id: "session-1" },
					lost,
				),
			).rejects.toThrow("Failed to fetch");
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			await save();
			answers[0]?.(unfinished);
			await vi.waitFor(() => expect(fetch).toHaveResolved());
			await new Promise((resolve) => setTimeout(resolve));

			expect(cached(SESSION)).toEqual(after);
			expect(cached(CURRENT)).toBeNull();
			expect(cached(LOGS)).toEqual(logs);
		});

		it("isn't brought back by a current session fetch that started before", async () => {
			cacheSession(unfinished);
			const old = Promise.withResolvers<WorkoutResult>();
			show(
				CURRENT,
				vi
					.fn<() => Promise<WorkoutResult | null>>()
					.mockResolvedValue(null)
					.mockReturnValueOnce(old.promise),
			);
			void queryClient.refetchQueries({ queryKey: CURRENT });

			await save();
			old.resolve(unfinished);
			await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));

			expect(cached(CURRENT)).toBeNull();
		});

		it("makes way for another unfinished session", async () => {
			cacheSession(unfinished);
			show(CURRENT, async () => active);

			await save();

			await vi.waitFor(() => expect(cached(CURRENT)).toEqual(active));
		});

		it("doesn't hide a different current session", async () => {
			cacheSession(unfinished, active);

			await save();

			expect(cached(CURRENT)).toEqual(active);
		});

		it("stays pending until the latest refresh of Logs", async () => {
			cacheSession(unfinished);
			const answers: ((data: unknown[]) => void)[] = [];
			for (const queryKey of [LOGS, CALENDAR]) {
				show(
					queryKey,
					() => new Promise<unknown[]>((resolve) => answers.push(resolve)),
				);
			}
			let settled = false;

			const saved = save().then(() => {
				settled = true;
			});
			await vi.waitFor(() => expect(answers).toHaveLength(2));
			await saveNewSession(queryClient, async () => otherSession);
			await vi.waitFor(() => expect(answers).toHaveLength(4));
			for (const answer of answers.slice(0, 3)) answer([]);
			await new Promise((resolve) => setTimeout(resolve));
			expect(settled).toBe(false);
			answers[3]?.([]);

			await saved;
		});
	});

	describe("a fetch that started before the edit was saved", () => {
		const before = session({ id: "set-1" });
		const saved = session({ id: "set-1", reps: 6 });

		/** Starts fetching `queryKey`. The first answer is held; later ones are `latest`. */
		function startFetch(queryKey: QueryKey, old: unknown, latest: unknown) {
			const answer = Promise.withResolvers<unknown>();
			const queryFn = vi
				.fn<() => Promise<unknown>>()
				.mockResolvedValue(latest)
				.mockReturnValueOnce(answer.promise);
			void queryClient.fetchQuery({ queryKey, queryFn }).catch(() => {});
			return {
				queryFn,
				answer: async () => {
					answer.resolve(old);
					await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
				},
			};
		}

		it.each([
			{ name: "session", queryKey: SESSION },
			{ name: "current session", queryKey: CURRENT },
		])(
			"can't overwrite the $name, and isn't repeated",
			async ({ queryKey }) => {
				cacheSession(before);
				const running = startFetch(queryKey, before, before);

				await saveSetEdit(
					queryClient,
					{ id: "set-1", reps: 6 },
					async () => saved,
				);
				await running.answer();

				expect(cached(queryKey)).toEqual(saved);
				expect(running.queryFn).toHaveBeenCalledOnce();
			},
		);

		it.each([
			{ state: "loaded", load: () => cacheSession(before) },
			{ state: "loading for the first time", load: () => {} },
		])(
			"is repeated for a Logs list that is $state, so that nothing else is lost",
			async ({ load }) => {
				load();
				const latest = [createWorkoutSession({ id: "session-4" }), saved];
				const running = startFetch(LOGS, [before], latest);

				await saveSetEdit(
					queryClient,
					{ id: "set-1", reps: 6 },
					async () => saved,
				);
				await running.answer();

				expect(cached(LOGS)).toEqual(latest);
			},
		);

		it("is repeated for a current session that hasn't loaded yet", async () => {
			const running = startFetch(CURRENT, before, saved);

			await saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				async () => saved,
			);
			await running.answer();

			expect(cached(CURRENT)).toEqual(saved);
		});

		it("can't undo an edit that overlapped another change", async () => {
			cacheSession(before);
			serve(() => new Promise(() => {}));
			const running = startFetch(CURRENT, before, saved);
			void saveWorkoutChange(queryClient, () => new Promise(() => {}));

			await saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				async () => saved,
			);
			expect(cached(CURRENT)).toEqual(saved);
			await running.answer();

			expect(cached(CURRENT)).toEqual(saved);
		});
	});

	describe("a dashboard fetch that started before the edit was saved", () => {
		const saved = finishedSession({ id: "set-1", weight: 140 });
		const saveEdit = () =>
			saveSetEdit(queryClient, { id: "set-1", weight: 140 }, async () => saved);

		it("can't make the old records count as fresh once the page is left", async () => {
			const answer = Promise.withResolvers<string>();
			const fetching = queryClient
				.fetchQuery({ queryKey: STATS, queryFn: () => answer.promise })
				.catch(() => {});

			await saveEdit();
			answer.resolve("old records");
			await fetching;

			expect(staleKeys()).toContainEqual(STATS);
		});

		it("is repeated for a page that is loading for the first time", async () => {
			queryClient.removeQueries({ queryKey: STATS });
			const answer = Promise.withResolvers<string>();
			const observer = new QueryObserver(queryClient, {
				queryKey: STATS,
				queryFn: vi
					.fn<() => Promise<string>>()
					.mockResolvedValue("new records")
					.mockReturnValueOnce(answer.promise),
			});
			const unsubscribe = observer.subscribe(() => {});

			await saveEdit();
			answer.resolve("old records");

			await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
			expect(cached(STATS)).toBe("new records");
			unsubscribe();
		});
	});

	/** What lists routine days, for a change to one day of `routine-1`. */
	const DAY_LIST_KEYS = [DAY_SEARCH, ROUTINES, SCHEDULED, ROUTINE];

	/** Caches what a change to a routine day must leave alone, and two routines. */
	function cacheAroundDay() {
		queryClient.setQueryData(ROUTINE, {});
		queryClient.setQueryData(OTHER_ROUTINE, {});
		cacheSession(finishedSession({ id: "set-1" }), active);
	}

	/** Starts a refetch of the day, as an add whose response was lost does. */
	async function startDayRefetch() {
		const lost = () => Promise.reject(new TypeError("Failed to fetch"));
		const owner = { type: "routineDay", id: "routine-day-1" } as const;
		const { answers } = holdFetches();
		await expect(saveAddedExercise(queryClient, owner, lost)).rejects.toThrow(
			"Failed to fetch",
		);
		await vi.waitFor(() => expect(answers).toHaveLength(1));
		return answers;
	}

	describe("creating or editing a routine day", () => {
		const changed = { description: "Pull", weekdays: [2, 4] };

		it("merges the returned fields into the cached day, which keeps its plan", async () => {
			const before = routineDay({ id: "set-1" });
			const fetchMock = serve(before);
			queryClient.setQueryData(DAY, before);
			cacheAroundDay();

			await expect(
				saveRoutineDay(queryClient, async () => createRoutineDay(changed)),
			).resolves.toEqual(createRoutineDay(changed));

			expect(cached(DAY)).toEqual({ ...before, ...changed });
			expect(staleKeys()).toEqual(DAY_LIST_KEYS);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("creates no entry for a day that isn't cached", async () => {
			const fetchMock = serve(routineDay());
			cacheAroundDay();

			await saveRoutineDay(queryClient, async () => createRoutineDay(changed));

			expect(queryClient.getQueryState(DAY)).toBeUndefined();
			expect(staleKeys()).toEqual(DAY_LIST_KEYS);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("starts over a first load of the day, which may have read the old name", async () => {
			const after = { ...routineDay({ id: "set-1" }), ...changed };
			const old = Promise.withResolvers<WorkoutResult>();
			show(
				DAY,
				vi
					.fn<() => Promise<WorkoutResult>>()
					.mockResolvedValue(after)
					.mockReturnValueOnce(old.promise),
			);

			await saveRoutineDay(queryClient, async () => createRoutineDay(changed));
			old.resolve(routineDay({ id: "set-1" }));

			await vi.waitFor(() => expect(cached(DAY)).toEqual(after));
		});

		it("changes nothing when it fails", async () => {
			const before = routineDay({ id: "set-1" });
			queryClient.setQueryData(DAY, before);
			cacheAroundDay();

			await expect(
				saveRoutineDay(queryClient, async () => {
					throw new Error("Failed to update routine day");
				}),
			).rejects.toThrow("Failed to update routine day");

			expect(cached(DAY)).toEqual(before);
			expect(staleKeys()).toEqual([]);
		});

		it.each([
			{ order: "in order", answerOrder: [0, 1] },
			{ order: "in reverse order", answerOrder: [1, 0] },
		])(
			"ends on the last schedule chosen when overlapping changes are answered $order",
			async ({ answerOrder }) => {
				const before = routineDay({ id: "set-1" });
				const chosen = [[1], [1, 3]];
				const latest = { ...before, weekdays: [1, 3] };
				serve(latest);
				queryClient.setQueryData(DAY, before);
				const answers = chosen.map((weekdays) => {
					const response = Promise.withResolvers<void>();
					const saved = saveRoutineDay(queryClient, async () => {
						await response.promise;
						return createRoutineDay({ weekdays });
					});
					return async () => {
						response.resolve();
						await saved;
					};
				});

				for (const index of answerOrder) await answers[index]?.();

				await vi.waitFor(() => expect(cached(DAY)).toEqual(latest));
				expect(staleKeys()).toContainEqual(SCHEDULED);
			},
		);

		it("can't be hidden by a routine fetch that an earlier schedule change started", async () => {
			const answers: ((data: string) => void)[] = [];
			queryClient.setQueryData(ROUTINE, "no schedule");
			show(
				ROUTINE,
				() => new Promise<string>((resolve) => answers.push(resolve)),
			);

			await saveRoutineDay(queryClient, async () => createRoutineDay());
			await saveRoutineDay(queryClient, async () => createRoutineDay());
			await vi.waitFor(() => expect(answers).toHaveLength(2));
			answers[1]?.("latest schedule");
			answers[0]?.("earlier schedule");
			await new Promise((resolve) => setTimeout(resolve));

			expect(cached(ROUTINE)).toBe("latest schedule");
		});

		it("keeps the new name when an earlier set edit is answered late", async () => {
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			const renamed = { ...routineDay({ id: "set-1", reps: 6 }), ...changed };
			serve(renamed);
			const response = Promise.withResolvers<WorkoutResult>();
			const edited = saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				() => response.promise,
			);

			await saveRoutineDay(queryClient, async () => createRoutineDay(changed));
			response.resolve(routineDay({ id: "set-1", reps: 6 }));
			await edited;

			await vi.waitFor(() => expect(cached(DAY)).toEqual(renamed));
		});

		it("doesn't fetch an uncached day just because it overlapped another change", async () => {
			const fetchMock = serve(routineDay());
			void saveWorkoutChange(queryClient, () => new Promise(() => {}));

			await saveRoutineDay(queryClient, async () => createRoutineDay(changed));

			expect(queryClient.getQueryState(DAY)).toBeUndefined();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("replaces a refetch of the day that may have read it before the change", async () => {
			const before = routineDay({ id: "set-1" });
			const after = { ...before, ...changed };
			queryClient.setQueryData(DAY, before);
			const answers = await startDayRefetch();

			await saveRoutineDay(queryClient, async () => createRoutineDay(changed));
			await vi.waitFor(() => expect(answers).toHaveLength(2));
			answers[1]?.(after);
			await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(1));
			answers[0]?.(before);
			await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(2));
			await new Promise((resolve) => setTimeout(resolve));

			expect(cached(DAY)).toEqual(after);
		});
	});

	describe("deleting a routine day", () => {
		const remove = () =>
			saveRoutineDayDeletion(queryClient, "routine-day-1", async () => ({
				success: true,
			}));

		it("empties its entry and refreshes what lists routine days", async () => {
			const fetchMock = serve(routineDay());
			queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
			cacheAroundDay();

			await expect(remove()).resolves.toEqual({ success: true });

			expect(cached(DAY)).toBeNull();
			expect(staleKeys()).toEqual([...DAY_LIST_KEYS, OTHER_ROUTINE]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("doesn't fetch the day for an editor that still shows it", async () => {
			queryClient.setQueryData(DAY, routineDay());
			const fetchDay = vi.fn(async () => null);
			show(DAY, fetchDay);

			await remove();

			expect(cached(DAY)).toBeNull();
			expect(fetchDay).not.toHaveBeenCalled();
		});

		it("changes nothing when it fails and the day is still on the server", async () => {
			const before = routineDay({ id: "set-1" });
			queryClient.setQueryData(DAY, before);
			cacheAroundDay();
			const fetchMock = serve(before);

			await expect(
				saveRoutineDayDeletion(queryClient, "routine-day-1", async () => {
					throw new Error("Failed to delete routine day");
				}),
			).rejects.toThrow("Failed to delete routine day");

			expect(cached(DAY)).toEqual(before);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
				"/api/routine-days/routine-day-1",
			);
		});

		it.each([
			{
				name: "a lost response",
				request: () => Promise.reject(new TypeError("Failed to fetch")),
			},
			{
				name: "a 404",
				request: () =>
					Promise.reject(new RequestError("Routine day not found", 404)),
			},
			{
				name: "a 408",
				request: () => Promise.reject(new RequestError("Request timeout", 408)),
			},
			{
				name: "a 500",
				request: () => Promise.reject(new RequestError("Server error", 500)),
			},
		])(
			"empties its entry and refreshes dependents when $name leaves it missing on the server",
			async ({ request }) => {
				queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
				cacheAroundDay();
				const fetchMock = mockJsonError("Routine day not found", {
					status: 404,
				});
				vi.stubGlobal("fetch", fetchMock);

				await expect(
					saveRoutineDayDeletion(queryClient, "routine-day-1", request),
				).resolves.toEqual({ success: true });

				expect(cached(DAY)).toBeNull();
				expect(staleKeys()).toEqual([...DAY_LIST_KEYS, OTHER_ROUTINE]);
				expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
					"/api/routine-days/routine-day-1",
				);
			},
		);

		it("rejects and marks routine day queries stale without awaiting when checking a lost delete also fails", async () => {
			const before = routineDay({ id: "set-1" });
			queryClient.setQueryData(DAY, before);
			cacheAroundDay();
			show(DAY, () => new Promise(() => {}));
			show(ROUTINE, () => new Promise(() => {}));
			vi.stubGlobal("fetch", () =>
				Promise.reject(new TypeError("Still offline")),
			);

			await expect(
				saveRoutineDayDeletion(queryClient, "routine-day-1", () =>
					Promise.reject(new TypeError("Failed to fetch")),
				),
			).rejects.toThrow("Failed to fetch");

			expect(cached(DAY)).toEqual(before);
			expect(staleKeys()).toEqual([
				DAY_SEARCH,
				ROUTINES,
				SCHEDULED,
				DAY,
				ROUTINE,
				OTHER_ROUTINE,
			]);
		});

		it.each([401, 403])(
			"rejects without marking queries stale when checking a lost delete fails with %i",
			async (status) => {
				const before = routineDay({ id: "set-1" });
				queryClient.setQueryData(DAY, before);
				cacheAroundDay();
				vi.stubGlobal("fetch", mockJsonError("Forbidden", { status }));

				await expect(
					saveRoutineDayDeletion(queryClient, "routine-day-1", () =>
						Promise.reject(new TypeError("Failed to fetch")),
					),
				).rejects.toThrow("Failed to fetch");

				expect(cached(DAY)).toEqual(before);
				expect(staleKeys()).toEqual([]);
			},
		);

		it.each([400, 401, 403])(
			"rejects a %i routine day delete failure immediately without probing",
			async (status) => {
				const before = routineDay({ id: "set-1" });
				queryClient.setQueryData(DAY, before);
				cacheAroundDay();
				const fetchMock = mockJsonError("Routine day not found", {
					status: 404,
				});
				vi.stubGlobal("fetch", fetchMock);

				await expect(
					saveRoutineDayDeletion(queryClient, "routine-day-1", () =>
						Promise.reject(new RequestError("Refused", status)),
					),
				).rejects.toThrow("Refused");

				expect(fetchMock).not.toHaveBeenCalled();
				expect(cached(DAY)).toEqual(before);
				expect(staleKeys()).toEqual([]);
			},
		);

		it("rejects without probing when the day was already deleted locally", async () => {
			await remove();
			const fetchMock = mockJsonError("Routine day not found", { status: 404 });
			vi.stubGlobal("fetch", fetchMock);

			await expect(
				saveRoutineDayDeletion(queryClient, "routine-day-1", () =>
					Promise.reject(new TypeError("Failed to fetch")),
				),
			).rejects.toThrow("Failed to fetch");

			expect(fetchMock).not.toHaveBeenCalled();
			expect(cached(DAY)).toBeNull();
		});

		it.each([
			{
				name: "a 404",
				settle: (probe: PromiseWithResolvers<Response>) =>
					probe.resolve(
						Response.json({ error: "Routine day not found" }, { status: 404 }),
					),
			},
			{
				name: "a network failure",
				settle: (probe: PromiseWithResolvers<Response>) =>
					probe.reject(new TypeError("Still offline")),
			},
			{
				name: "a 200 response",
				settle: (probe: PromiseWithResolvers<Response>) =>
					probe.resolve(Response.json(routineDay({ id: "set-1" }))),
			},
		])(
			"rethrows without touching the cache when a concurrent delete finishes before the probe returns $name",
			async ({ settle }) => {
				queryClient.setQueryData(DAY, routineDay({ id: "set-1" }));
				cacheAroundDay();
				const probe = Promise.withResolvers<Response>();
				const fetchMock = vi.fn(() => probe.promise);
				vi.stubGlobal("fetch", fetchMock);

				const lostAttempt = saveRoutineDayDeletion(
					queryClient,
					"routine-day-1",
					() => Promise.reject(new TypeError("Failed to fetch")),
				);
				await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

				await remove();
				// Reset stale marks so any extra invalidation from the late probe stands out.
				for (const key of [...DAY_LIST_KEYS, OTHER_ROUTINE]) {
					queryClient.setQueryData(key, []);
				}
				expect(staleKeys()).toEqual([]);

				settle(probe);
				await expect(lostAttempt).rejects.toThrow("Failed to fetch");

				expect(cached(DAY)).toBeNull();
				expect(staleKeys()).toEqual([]);
			},
		);

		it.each([
			{
				late: "a set edit",
				send: (request: () => Promise<WorkoutResult>) =>
					saveSetEdit(queryClient, { id: "set-1", reps: 5 }, request),
			},
			{
				late: "a set group change",
				send: (request: () => Promise<WorkoutResult>) =>
					saveWorkoutChange(queryClient, request),
			},
			{
				late: "a set deletion",
				send: (request: () => Promise<WorkoutResult>) =>
					saveDeletion(
						queryClient,
						{ type: "routineDay", id: "routine-day-1" },
						"set-2",
						request,
					),
			},
			{
				late: "a reorder",
				send: (request: () => Promise<WorkoutResult>) =>
					savePositionChange(queryClient, request),
			},
			{
				late: "a rename",
				send: (_: unknown) =>
					saveRoutineDay(queryClient, async () => createRoutineDay()),
			},
		])(
			"sends no request for it after $late answered late",
			async ({ send }) => {
				const before = routineDay({ id: "set-1" });
				queryClient.setQueryData(DAY, before);
				const fetchMock = serve(before);
				const answer = Promise.withResolvers<WorkoutResult>();
				const late = send(() => answer.promise);

				await remove();
				answer.resolve(before);
				await late;
				await new Promise((resolve) => setTimeout(resolve));

				expect(cached(DAY)).toBeNull();
				expect(fetchMock).not.toHaveBeenCalled();
			},
		);

		it("isn't brought back by a refetch that started before", async () => {
			const before = routineDay({ id: "set-1" });
			queryClient.setQueryData(DAY, before);
			const answers = await startDayRefetch();

			await remove();
			answers[0]?.(before);
			await vi.waitFor(() => expect(fetch).toHaveResolved());
			await new Promise((resolve) => setTimeout(resolve));

			expect(cached(DAY)).toBeNull();
		});
	});
});
