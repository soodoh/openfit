import {
	type QueryClient,
	type QueryKey,
	QueryObserver,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import type { WorkoutSession } from "@/lib/types";
import { mockJsonError } from "@/test/fetch";
import {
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
	saveRestoredSet,
	saveSetEdit,
	saveWorkoutChange,
	trackWorkoutChange,
} from "./workout-cache";

const FINISHED = new Date("2026-01-01T01:00:00.000Z");

const SESSION = queryKeys.sessions.detail("session-1");
const CURRENT = queryKeys.sessions.current();
const LOGS = queryKeys.sessions.lists();
const CALENDAR = queryKeys.sessions.byDateRange(0, 1);
const DAY = queryKeys.routineDays.detail("routine-day-1");
const DAY_SEARCH = queryKeys.routineDays.search("push");
const ROUTINES = queryKeys.routines.lists();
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
			const deletion = saveDeletion(queryClient, "set-2", async () => deleted);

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

		it("waits for a new refetch when a reorder is saved during its own", async () => {
			cacheSession(before);
			const { answers } = holdFetches();
			const changes = startBoth();
			changes.answerAddition(added);
			await vi.waitFor(() => expect(answers).toHaveLength(1));

			await trackWorkoutChange(queryClient, async () => added);
			await vi.waitFor(() => expect(answers).toHaveLength(2));
			answers[0]?.(added);
			await vi.waitFor(() => expect(fetch).toHaveResolvedTimes(1));
			await new Promise((resolve) => setTimeout(resolve));
			expect(changes.isAdditionSettled()).toBe(false);
			answers[1]?.(added);
			await changes.additionSaved;

			expect(cached(SESSION)).toEqual(added);
		});

		it("marks a finished session's records stale", async () => {
			const finished = finishedSession({ id: "set-1" });
			cacheSession(finished);
			serve(finished);
			const other = trackWorkoutChange(queryClient, async () => finished);

			await saveWorkoutChange(queryClient, async () => finished);
			await other;

			expect(staleKeys()).toEqual(RECORD_KEYS);
		});
	});

	describe.each([
		{
			change: "deleting a set",
			save: (request: () => Promise<WorkoutResult>) =>
				saveDeletion(queryClient, "set-2", request),
			before: [{ id: "set-1" }, { id: "set-2" }],
			after: [{ id: "set-1" }],
		},
		{
			change: "restoring a set",
			save: (request: () => Promise<WorkoutResult>) =>
				saveRestoredSet(queryClient, request),
			before: [{ id: "set-1" }],
			after: [{ id: "set-1" }, { id: "set-2" }],
		},
	])("$change", ({ save, before, after }) => {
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

			await save(async () => saved);

			expect(cached(DAY)).toEqual(saved);
			expect(staleKeys()).toEqual([SCHEDULED]);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("changes nothing when it fails", async () => {
			const fetchMock = serve(session());
			const unchanged = finishedSession(...before);
			cacheSession(unchanged);

			await expect(
				save(async () => {
					throw new Error("Failed to save");
				}),
			).rejects.toThrow("Failed to save");

			expect(cached(SESSION)).toEqual(unchanged);
			expect(staleKeys()).toEqual([]);
			expect(fetchMock).not.toHaveBeenCalled();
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
				const saved = save(async () => answer).then(() => {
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

			void saveDeletion(queryClient, id, async () => workout);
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
			const other = trackWorkoutChange(queryClient, async () => before);

			await saveSetEdit(
				queryClient,
				{ id: "set-1", reps: 6 },
				async () => saved,
			);
			await other;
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
});
