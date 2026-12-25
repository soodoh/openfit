import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import {
	useBulkEditSetGroup,
	useReorderSets,
	useSession,
	useUpdateSetGroup,
} from "@/hooks";
import { queryKeys } from "@/lib/query-keys";
import { getToastsSnapshot, toast } from "@/lib/toast";
import { SetType, type WorkoutSession } from "@/lib/types";
import { findWorkoutSet } from "@/lib/workout-cache";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import {
	createWorkoutSession,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { type SetLogger, useSetLogger } from "./use-set-logger";
import { WorkoutRestProvider } from "./WorkoutRestContext";

// The real mutation hooks and workout cache run here, over a small stand-in for
// the server.

type Answer = "save" | "fail" | "lose-after-save" | "not-found";
type Change = { method: string; url: string; body: Record<string, unknown> };

const UNIT_NAMES: Record<string, string> = {
	reps: "Repetitions",
	seconds: "Seconds",
	lb: "lb",
	kg: "kg",
};

/** Saves changes as the server would, and records them. */
function stubServer(session: WorkoutSession) {
	const stored = structuredClone(session);
	const changes: Change[] = [];
	const holds: Promise<Answer>[] = [];
	let removed: WorkoutSession["setGroups"] = [];
	const apply = ({ method, url, body }: Change) => {
		if (method === "DELETE") {
			removed = stored.setGroups;
			stored.setGroups = [];
		} else if (url === "/api/sets/restore") {
			stored.setGroups = removed;
		} else if (url === "/api/sets/reorder") {
			// The only set stays where it is.
		} else if (url === "/api/set-groups/group-1/bulk-edit") {
			for (const set of stored.setGroups[0].sets) Object.assign(set, body);
		} else if (url === "/api/set-groups/group-1") {
			Object.assign(stored.setGroups[0], body);
		} else {
			const [set] = stored.setGroups[0].sets;
			Object.assign(set, body);
			set.repetitionUnit.id = set.repetitionUnitId;
			set.repetitionUnit.name = UNIT_NAMES[set.repetitionUnitId];
			set.weightUnit.id = set.weightUnitId;
			set.weightUnit.name = UNIT_NAMES[set.weightUnitId];
		}
	};
	const server = {
		changes,
		stored,
		/** While set, refetches of the workout wait for this. */
		refetchGate: undefined as Promise<void> | undefined,
		/** How many changes are held open now. */
		held: 0,
		/** Holds the next unheld change open until it is answered. */
		hold: () => {
			const answer = Promise.withResolvers<Answer>();
			holds.push(answer.promise);
			return answer.resolve;
		},
		failNext: () => {
			holds.push(Promise.resolve("fail"));
		},
		loseNextAfterSave: () => {
			holds.push(Promise.resolve("lose-after-save"));
		},
		notFoundNext: () => {
			holds.push(Promise.resolve("not-found"));
		},
	};
	vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
		if (init) {
			const change = {
				method: init.method ?? "GET",
				url,
				body: init.body ? JSON.parse(String(init.body)) : {},
			};
			changes.push(change);
			const hold = holds.shift();
			server.held++;
			const answer = (await hold) ?? "save";
			server.held--;
			if (answer === "fail") return createJsonErrorResponse("Server exploded");
			if (answer === "not-found") {
				return createJsonErrorResponse("Set not found", { status: 404 });
			}
			apply(change);
			if (answer === "lose-after-save") {
				throw new TypeError("Failed to fetch");
			}
		} else {
			await server.refetchGate;
		}
		return createJsonSuccessResponse(structuredClone(stored));
	});
	return server;
}

/** Lets queries tell React about a change, which they do in a later task. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** Renders the logger of `set-1`, which shows that set as it is in the cache. */
async function renderLogger(
	overrides: WorkoutSetOverrides = {},
	{
		active = true,
		frozen = false,
	}: {
		active?: boolean;
		/** Keeps showing the first set, like a list that hasn't refreshed. */
		frozen?: boolean;
	} = {},
) {
	const session = createWorkoutSession({
		setGroups: [
			{
				id: "group-1",
				type: "SUPERSET",
				comment: "Slow",
				sets: [{ id: "set-1", restTime: 75, ...overrides }],
			},
		],
	});
	const server = stubServer(session);
	const { queryClient, wrapper: QueryWrapper } = createTestQueryWrapper({
		defaultOptions: {
			queries: {
				gcTime: Number.POSITIVE_INFINITY,
				staleTime: Number.POSITIVE_INFINITY,
			},
		},
	});
	const queryKey = queryKeys.sessions.detail(session.id);
	queryClient.setQueryData(queryKey, session);
	const startRest = vi.fn();
	const [setGroup] = session.setGroups;
	const { result, act, unmount } = await renderHook(
		() => {
			const { data = session } = useSession(session.id);
			const [first] = setGroup.sets;
			const set = frozen ? first : (findWorkoutSet(data, "set-1") ?? first);
			return {
				session: data,
				set,
				logger: useSetLogger({
					set,
					origin: {
						owner: { type: "session", id: session.id },
						setGroup,
						groupPosition: 2,
						position: 1,
					},
					active,
				}),
				bulkEdit: useBulkEditSetGroup(),
				updateGroup: useUpdateSetGroup(),
				reorder: useReorderSets(),
			};
		},
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(
					QueryWrapper,
					null,
					createElement(WorkoutRestProvider, { start: startRest, children }),
				),
		},
	);
	const saved = async () => {
		await settled();
		await vi.waitFor(() => expect(queryClient.isMutating()).toBe(server.held));
		await settled();
	};
	return {
		server,
		startRest,
		unmount,
		session: () => result.current.session,
		set: () => result.current.set,
		logger: () => result.current.logger,
		hooks: () => result.current,
		/** Runs one step to its end, with every save that isn't held open. */
		run: async <Result>(step: (logger: SetLogger) => Result) => {
			let outcome: Awaited<Result> | undefined;
			await act(async () => {
				outcome = await step(result.current.logger);
				await saved();
			});
			return outcome;
		},
		/** Starts something that a held change keeps from ending. */
		start: (step: (logger: SetLogger) => unknown) =>
			act(async () => {
				void step(result.current.logger);
				await settled();
			}),
		answer: (respond: (answer: Answer) => void, answer: Answer) =>
			act(async () => {
				respond(answer);
				await saved();
			}),
		/** Shows a workout that was changed elsewhere, for example on another device. */
		changeElsewhere: (
			fields: Partial<WorkoutSession["setGroups"][0]["sets"][0]>,
		) =>
			act(async () => {
				Object.assign(server.stored.setGroups[0].sets[0], fields);
				queryClient.setQueryData(queryKey, structuredClone(server.stored));
				await settled();
			}),
	};
}

const toasts = () =>
	getToastsSnapshot().map(({ title, description }) => [title, description]);

const undo = () =>
	getToastsSnapshot()
		.find(({ action }) => action?.label === "Undo")
		?.action?.onClick();

describe("useSetLogger", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe("logging", () => {
		it("saves what is entered and starts the saved rest once, even when pressed twice", async () => {
			const { server, startRest, set, logger, run, start, answer } =
				await renderLogger();
			// Changed on another device, so not what the row shows.
			server.stored.setGroups[0].sets[0].restTime = 120;
			await run(({ setEntry }) => {
				setEntry("weight", "62,5");
				setEntry("reps", "0");
			});
			const respond = server.hold();

			await start(({ toggleLogged }) => {
				void toggleLogged();
				void toggleLogged();
			});
			await start(({ toggleLogged }) => toggleLogged());

			expect(logger().saving).toBe(true);
			expect(startRest).not.toHaveBeenCalled();
			await answer(respond, "save");

			expect(server.changes).toEqual([
				{
					method: "PATCH",
					url: "/api/sets/set-1",
					body: { completed: true, weight: 62.5, reps: 0 },
				},
			]);
			expect(startRest).toHaveBeenCalledExactlyOnceWith(120);
			expect(set()).toMatchObject({ completed: true, weight: 62.5, reps: 0 });
			expect(logger()).toMatchObject({
				saving: false,
				readOnly: true,
				entries: { weight: "62.5", reps: "0" },
			});
		});

		it("keeps the entries of a failed log for another try, without starting rest", async () => {
			const { server, startRest, set, logger, run } = await renderLogger();
			await run(({ setEntry }) => setEntry("weight", "62,5"));
			server.failNext();

			await run(({ toggleLogged }) => toggleLogged());

			expect(logger()).toMatchObject({
				problem: "log",
				saving: false,
				readOnly: false,
				entries: { weight: "62,5", reps: "8" },
			});
			expect(set().completed).toBe(false);
			expect(startRest).not.toHaveBeenCalled();

			await run(({ toggleLogged }) => toggleLogged());

			expect(logger().problem).toBeUndefined();
			expect(set()).toMatchObject({ completed: true, weight: 62.5 });
			expect(startRest).toHaveBeenCalledExactlyOnceWith(75);
		});

		it.each([
			["weight", "12x"],
			["reps", "1.5"],
		] as const)("refuses to log a %s of %j", async (field, value) => {
			const { server, startRest, logger, run } = await renderLogger();
			await run(({ setEntry }) => setEntry(field, value));

			await run(({ toggleLogged }) => toggleLogged());

			expect(logger().problem).toBe(field);
			expect(logger().entries[field]).toBe(value);
			expect(server.changes).toEqual([]);
			expect(startRest).not.toHaveBeenCalled();

			await run(({ setEntry }) => setEntry(field, "5"));

			expect(logger().problem).toBeUndefined();
		});

		it("doesn't start rest for a set without a rest time", async () => {
			const { startRest, set, run } = await renderLogger({ restTime: 0 });

			await run(({ toggleLogged }) => toggleLogged());

			expect(set().completed).toBe(true);
			expect(startRest).not.toHaveBeenCalled();
		});

		it("unlogs a set without starting rest, and makes it editable again", async () => {
			const { server, startRest, set, logger, run } = await renderLogger({
				completed: true,
			});

			await run(({ toggleLogged }) => toggleLogged());

			expect(server.changes).toEqual([
				{
					method: "PATCH",
					url: "/api/sets/set-1",
					body: { completed: false },
				},
			]);
			expect(set().completed).toBe(false);
			expect(logger().readOnly).toBe(false);
			expect(startRest).not.toHaveBeenCalled();

			await run(({ editSet }) => editSet({ rpe: 9 }));

			expect(set().rpe).toBe(9);
		});

		it("keeps a set logged when unlogging it fails", async () => {
			const { server, startRest, set, logger, run } = await renderLogger({
				completed: true,
			});
			server.failNext();

			await run(({ toggleLogged }) => toggleLogged());

			expect(set().completed).toBe(true);
			expect(logger()).toMatchObject({ problem: "unlog", readOnly: true });
			expect(startRest).not.toHaveBeenCalled();
		});
	});

	describe("field edits", () => {
		/** An uncontrolled field that was showing `saved` and now holds `typed`. */
		const field = (saved: string, typed: string) => {
			const input = document.createElement("input");
			input.defaultValue = saved;
			input.value = typed;
			return input;
		};

		it("saves units, rest time and effort", async () => {
			const { server, set, run } = await renderLogger();

			await run(({ editSet }) => editSet({ repetitionUnitId: "seconds" }));
			await run(({ editSet }) => editSet({ weightUnitId: "kg" }));
			await run(({ editSet }) => editSet({ rpe: 8.5 }));
			await run(({ saveRest }) => saveRest(120));

			expect(server.changes.map(({ body }) => body)).toEqual([
				{ repetitionUnitId: "seconds" },
				{ weightUnitId: "kg" },
				{ rpe: 8.5 },
				{ restTime: 120 },
			]);
			expect(set()).toMatchObject({
				repetitionUnit: { name: "Seconds" },
				weightUnit: { name: "kg" },
				rpe: 8.5,
				restTime: 120,
			});
			expect(toasts()).toEqual([]);
		});

		it("saves what a field holds once it is left, even in a finished session's logged set", async () => {
			const { set, run } = await renderLogger(
				{ completed: true },
				{ active: false },
			);

			await run(({ saveField }) => saveField(field("135", "62,5"), "weight"));
			await run(({ saveField }) => saveField(field("8", "0"), "reps"));

			expect(set()).toMatchObject({ weight: 62.5, reps: 0, completed: true });
		});

		it.each([
			["reps", ""],
			["reps", "-5"],
			["reps", "12x"],
			["reps", "1.5"],
			["weight", ""],
			["weight", "-5"],
			["weight", "abc"],
		] as const)(
			"puts the saved %s back and saves nothing for %j",
			async (name, typed) => {
				const { server, run } = await renderLogger({}, { active: false });
				const input = field("42", typed);

				await run(({ saveField }) => saveField(input, name));

				expect(input.value).toBe("42");
				expect(server.changes).toEqual([]);
			},
		);

		it("reports a failed edit and restores its field, after a later save and once the row has closed", async () => {
			const { server, run, start, answer, unmount } = await renderLogger(
				{},
				{ active: false },
			);
			const reps = field("8", "10");
			const respond = server.hold();
			await start(({ saveField }) => saveField(reps, "reps"));
			await run(({ saveField }) => saveField(field("135", "155"), "weight"));
			await unmount();

			await answer(respond, "fail");

			expect(toasts()).toEqual([["Failed to save set", "Server exploded"]]);
			expect(reps.value).toBe("8");
		});

		it("keeps an entry typed after the one that failed to save", async () => {
			const { server, start, answer } = await renderLogger(
				{},
				{ active: false },
			);
			const reps = field("8", "10");
			const respond = server.hold();
			await start(({ saveField }) => saveField(reps, "reps"));
			reps.value = "12";

			await answer(respond, "fail");

			expect(toasts()).toEqual([["Failed to save set", "Server exploded"]]);
			expect(reps.value).toBe("12");
		});

		it("leaves a failed rest time to the editor that saves it", async () => {
			const { server, run } = await renderLogger();
			server.failNext();

			await run(({ saveRest }) =>
				expect(saveRest(120)).rejects.toThrow("Server exploded"),
			);

			expect(toasts()).toEqual([]);
		});

		it("changes the set type, and reports a failed change", async () => {
			const { server, set, run } = await renderLogger();
			server.failNext();

			await expect(
				run(({ changeType }) => changeType(SetType.DROPSET)),
			).resolves.toBe(false);

			expect(set().type).toBe(SetType.NORMAL);
			expect(toasts()).toEqual([
				["Couldn't change the set type", "Server exploded"],
			]);
			await expect(
				run(({ changeType }) => changeType(SetType.DROPSET)),
			).resolves.toBe(true);
			expect(set().type).toBe(SetType.DROPSET);
		});
	});

	describe("a logged set in an active workout", () => {
		/** Tries every way of editing a field. */
		const editEverything = async (logger: SetLogger) => {
			logger.setEntry("weight", "999");
			logger.setEntry("reps", "999");
			logger.editSet({
				reps: 999,
				weight: 999,
				repetitionUnitId: "seconds",
				weightUnitId: "kg",
				rpe: 10,
				type: SetType.FAILURE,
			});
			const input = document.createElement("input");
			input.defaultValue = "135";
			input.value = "999";
			logger.saveField(input, "weight");
			expect(input.value).toBe("135");
			await logger.saveRest(999);
			await logger.changeType(SetType.FAILURE);
		};

		it("refuses every field edit until it is unlogged", async () => {
			const { server, logger, run } = await renderLogger({ completed: true });
			expect(logger().readOnly).toBe(true);

			await run(editEverything);

			expect(server.changes).toEqual([]);
			expect(toasts()).toEqual([]);
			await run(({ toggleLogged }) => toggleLogged());
			expect(logger()).toMatchObject({
				readOnly: false,
				entries: { weight: "135", reps: "8" },
			});
		});

		it("refuses field edits while it is being logged", async () => {
			const { server, logger, run, start, answer } = await renderLogger();
			const respond = server.hold();

			// In one go, so before the row has rendered again.
			await start((current) => {
				void current.toggleLogged();
				return editEverything(current);
			});
			expect(logger().readOnly).toBe(true);
			await run(editEverything);
			await answer(respond, "fail");

			expect(server.changes).toHaveLength(1);
			expect(logger()).toMatchObject({
				readOnly: false,
				problem: "log",
				entries: { weight: "135", reps: "8" },
			});
		});
	});

	describe("delete and Undo", () => {
		const restored = (server: { changes: Change[] }) =>
			server.changes.filter(({ url }) => url === "/api/sets/restore");
		const expectedLoggedRestore = {
			method: "POST",
			url: "/api/sets/restore",
			body: {
				owner: { type: "session", id: "session-1" },
				setGroup: {
					id: "group-1",
					type: "SUPERSET",
					comment: "Slow",
					position: 2,
				},
				set: {
					id: "set-1",
					exerciseId: "exercise-1",
					type: SetType.WARMUP,
					reps: 8,
					repetitionUnitId: "reps",
					weight: 135,
					weightUnitId: "lb",
					restTime: 75,
					rpe: 7.5,
					completed: true,
					position: 1,
				},
			},
		};

		it("deletes a logged set and restores it where it was", async () => {
			const { server, run } = await renderLogger({
				type: SetType.WARMUP,
				rpe: 7.5,
				completed: true,
			});

			await expect(run(({ deleteSet }) => deleteSet())).resolves.toBe(true);

			expect(server.changes).toEqual([
				{ method: "DELETE", url: "/api/sets/set-1", body: {} },
			]);
			expect(toasts()).toEqual([["Set deleted", undefined]]);
			await run(undo);

			expect(restored(server)).toEqual([expectedLoggedRestore]);
		});

		it("offers Undo once the row is gone, and says when restoring fails", async () => {
			const { server, run, start, answer, unmount } = await renderLogger();
			const respond = server.hold();
			await start(({ deleteSet }) => deleteSet());
			await unmount();
			await answer(respond, "save");
			server.failNext();

			await run(undo);

			expect(toasts()).toEqual([
				["Set deleted", undefined],
				["Failed to restore set", "Server exploded"],
			]);
		});

		it("lets Retry restore a deleted set with its original values after repeated failures once the row is gone", async () => {
			const { server, run, start, answer, unmount } = await renderLogger({
				type: SetType.WARMUP,
				rpe: 7.5,
				completed: true,
			});
			const respond = server.hold();
			await start(({ deleteSet }) => deleteSet());
			await unmount();
			await answer(respond, "save");

			// Match Toaster's dismiss-on-action contract so each retry must come from a fresh toast.
			const pressAction = (label: string) => {
				const item = getToastsSnapshot().find(
					({ action }) => action?.label === label,
				);
				if (!item?.action) {
					throw new Error(`Expected toast action "${label}"`);
				}
				const result = item.action.onClick();
				toast.dismiss(item.id);
				return result;
			};

			const expectRetryToast = () => {
				const items = getToastsSnapshot();
				expect(items).toHaveLength(1);
				expect(items[0]).toMatchObject({
					variant: "destructive",
					title: "Failed to restore set",
					description: "Server exploded",
					action: { label: "Retry" },
				});
				return items[0].id;
			};

			server.failNext();
			await run(() => pressAction("Undo"));
			const firstFailureId = expectRetryToast();

			server.failNext();
			await run(() => pressAction("Retry"));
			const secondFailureId = expectRetryToast();
			expect(secondFailureId).not.toBe(firstFailureId);

			await run(() => pressAction("Retry"));
			expect(getToastsSnapshot()).toEqual([]);

			expect(restored(server)).toEqual([
				expectedLoggedRestore,
				expectedLoggedRestore,
				expectedLoggedRestore,
			]);
			expect(server.stored.setGroups).toHaveLength(1);
			expect(server.stored.setGroups[0].sets).toHaveLength(1);
		});

		it("restores the latest saved values, before the row shows them", async () => {
			const { run, server, hooks } = await renderLogger({}, { frozen: true });
			await run(({ changeType }) => changeType(SetType.WARMUP));
			await run(({ saveRest }) => saveRest(120));
			await run(() => hooks().bulkEdit.mutateAsync({ id: "group-1", rpe: 9 }));
			await run(() =>
				hooks().updateGroup.mutateAsync({ id: "group-1", comment: "Fast" }),
			);

			await run(({ deleteSet }) => deleteSet());
			await run(undo);

			expect(restored(server)[0]?.body).toMatchObject({
				setGroup: { comment: "Fast" },
				set: { type: SetType.WARMUP, restTime: 120, rpe: 9 },
			});
		});

		it("restores an edit still being saved, but not one that failed", async () => {
			const { server, run, start, answer } = await renderLogger();
			server.failNext();
			await run(({ editSet }) => editSet({ rpe: 9 }));
			const respond = server.hold();
			await start(({ editSet }) => editSet({ repetitionUnitId: "seconds" }));

			await start(({ deleteSet }) => deleteSet());
			await start(undo);
			await answer(respond, "save");

			expect(restored(server)[0]?.body).toMatchObject({
				set: { rpe: null, repetitionUnitId: "seconds" },
			});
		});

		it("offers Undo before the workout has been refetched", async () => {
			const { server, logger, run, start, answer } = await renderLogger();
			const refetch = Promise.withResolvers<void>();
			server.refetchGate = refetch.promise;
			const respond = server.hold();
			await start(({ editSet }) => editSet({ rpe: 9 }));

			await start(({ deleteSet }) => deleteSet());

			await vi.waitFor(() =>
				expect(toasts()).toEqual([["Set deleted", undefined]]),
			);
			expect(logger().canDelete).toBe(false);
			refetch.resolve();
			await answer(respond, "save");
			await run(undo);
			expect(restored(server)[0]?.body).toMatchObject({ set: { rpe: 9 } });
		});

		it("restores what was changed elsewhere since the last save", async () => {
			const { server, run, changeElsewhere } = await renderLogger();
			await run(({ editSet }) => editSet({ rpe: 9 }));
			await changeElsewhere({ rpe: 7 });

			await run(({ deleteSet }) => deleteSet());
			await run(undo);

			expect(restored(server)[0]?.body).toMatchObject({ set: { rpe: 7 } });
		});

		it("reports a failed delete and keeps the set", async () => {
			const { server, run } = await renderLogger();
			server.failNext();

			await expect(run(({ deleteSet }) => deleteSet())).resolves.toBe(false);

			expect(toasts()).toEqual([["Failed to delete set", "Server exploded"]]);
			expect(server.stored.setGroups).toHaveLength(1);
		});

		it("removes the set and offers Undo when DELETE committed before its response was lost", async () => {
			const { server, session, run } = await renderLogger({
				type: SetType.WARMUP,
				rpe: 7.5,
				completed: true,
			});
			server.loseNextAfterSave();

			await expect(run(({ deleteSet }) => deleteSet())).resolves.toBe(true);

			expect(session().setGroups).toEqual([]);
			expect(server.stored.setGroups).toEqual([]);
			expect(toasts()).toEqual([["Set deleted", undefined]]);

			await run(undo);

			expect(restored(server)).toEqual([expectedLoggedRestore]);
			expect(server.stored.setGroups).toHaveLength(1);
		});

		it("removes the set and offers Undo when DELETE returns 404 for an already-deleted set", async () => {
			const { server, session, run } = await renderLogger({
				type: SetType.WARMUP,
				rpe: 7.5,
				completed: true,
			});
			server.stored.setGroups = [];
			server.notFoundNext();

			await expect(run(({ deleteSet }) => deleteSet())).resolves.toBe(true);

			expect(session().setGroups).toEqual([]);
			expect(toasts()).toEqual([["Set deleted", undefined]]);

			await run(undo);

			expect(restored(server)).toEqual([expectedLoggedRestore]);
		});

		it.each(["delete", "restore", "reorder"] as const)(
			"does nothing while a %s is still moving sets",
			async (change) => {
				const { server, logger, hooks, run, start, answer } =
					await renderLogger();
				if (change === "restore") await run(({ deleteSet }) => deleteSet());
				const respond = server.hold();
				await start(({ deleteSet }) => {
					if (change === "delete") return deleteSet();
					if (change === "restore") return undo();
					return hooks().reorder.mutateAsync({
						setGroupId: "group-1",
						setIds: ["set-1"],
					});
				});
				const sent = server.changes.length;
				expect(logger().canDelete).toBe(false);

				await start(({ deleteSet }) => deleteSet());

				expect(server.changes).toHaveLength(sent);
				await answer(respond, "save");
				expect(logger().canDelete).toBe(true);
			},
		);
	});
});
