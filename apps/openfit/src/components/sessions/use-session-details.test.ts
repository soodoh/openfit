import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "vitest-browser-react";
import type { WorkoutSession } from "@/lib/types";
import {
	createWorkoutSession,
	type WorkoutSessionOverrides,
} from "@/test/fixtures";
import { useSessionDetails } from "./use-session-details";

/** A finished session. Its times are local, as the forms show them. */
const finished = (overrides: WorkoutSessionOverrides = {}) =>
	createWorkoutSession({
		id: "legs",
		name: "Legs",
		notes: "Easy",
		impression: 2,
		startTime: new Date("2026-03-10T09:00:05"),
		endTime: new Date("2026-03-10T10:00:40"),
		...overrides,
	});

/** The same session after a change made elsewhere to every detail. */
const changedElsewhere = finished({
	name: "Push day",
	notes: "Hard",
	impression: 5,
	startTime: new Date("2026-03-08T08:00:15"),
	endTime: new Date("2026-03-08T09:30:20"),
});

/** The draft of an existing session, and `refetch` to rerender it as newly saved. */
async function renderUpdate(session: WorkoutSession = finished()) {
	const { result, rerender, act } = await renderHook(
		(shown: WorkoutSession = session) => useSessionDetails(shown),
	);
	return {
		result,
		refetch: rerender,
		change: (...change: Parameters<typeof result.current.change>) =>
			act(() => result.current.change(...change)),
		reset: () => act(() => result.current.reset()),
	};
}

describe("useSessionDetails for an existing session", () => {
	it("shows what is saved, and sends all but the times", async () => {
		const { result } = await renderUpdate();

		expect(result.current.changed).toBe(false);
		expect(result.current.details).toEqual({
			name: "Legs",
			notes: "Easy",
			impression: 2,
			start: {
				date: "2026-03-10",
				time: "09:00",
				value: new Date("2026-03-10T09:00:05"),
			},
			end: {
				date: "2026-03-10",
				time: "10:00",
				value: new Date("2026-03-10T10:00:40"),
			},
		});
		expect(result.current.read()).toEqual({
			kind: "update",
			request: { id: "legs", name: "Legs", notes: "Easy", impression: 2 },
		});
	});

	it("follows a refetch in every field the user didn't change", async () => {
		const { result, change, refetch } = await renderUpdate();
		await change("name", "My name");

		await refetch(changedElsewhere);

		expect(result.current.details).toMatchObject({
			name: "My name",
			notes: "Hard",
			impression: 5,
			start: { date: "2026-03-08", time: "08:00" },
			end: { date: "2026-03-08", time: "09:30" },
		});
		expect(result.current.read()).toEqual({
			kind: "update",
			request: { id: "legs", name: "My name", notes: "Hard", impression: 5 },
		});
	});

	it("keeps every field the user changed through a refetch", async () => {
		const { result, change, refetch } = await renderUpdate();
		await change("name", "My name");
		await change("notes", "My notes");
		await change("impression", 4);
		await change("start", { date: "2026-03-10", time: "08:45" });
		await change("end", new Date("2026-03-10T10:15"));

		await refetch(changedElsewhere);

		expect(result.current.changed).toBe(true);
		expect(result.current.read()).toEqual({
			kind: "update",
			request: {
				id: "legs",
				name: "My name",
				notes: "My notes",
				impression: 4,
				startTime: new Date("2026-03-10T08:45").getTime(),
				endTime: new Date("2026-03-10T10:15").getTime(),
			},
		});
	});

	it("follows again once a value is put back, a time to the minute", async () => {
		const { result, change, refetch } = await renderUpdate();
		await change("name", "My name");
		await change("start", { date: "2026-03-10", time: "" });
		await change("end", new Date("2026-03-10T10:15"));
		expect(result.current.changed).toBe(true);

		await change("name", "Legs");
		await change("start", { date: "2026-03-10", time: "09:00" });
		await change("end", new Date("2026-03-10T10:00"));

		expect(result.current.changed).toBe(false);
		expect(result.current.details).toMatchObject({
			start: { value: new Date("2026-03-10T09:00:05") },
			end: { value: new Date("2026-03-10T10:00:40") },
		});
		await refetch(changedElsewhere);
		expect(result.current.details).toMatchObject({
			name: "Push day",
			start: { value: new Date("2026-03-08T08:00:15") },
			end: { value: new Date("2026-03-08T09:30:20") },
		});
	});

	it("has no changes once what is saved matches the draft", async () => {
		const { result, change, refetch } = await renderUpdate();
		await change("name", "Push day");
		await change("start", { date: "2026-03-08", time: "08:00" });
		expect(result.current.changed).toBe(true);

		await refetch(changedElsewhere);

		expect(result.current.changed).toBe(false);
		expect(result.current.read()).toEqual({
			kind: "update",
			request: { id: "legs", name: "Push day", notes: "Hard", impression: 5 },
		});
	});

	it("sends a cleared rating as none, also after a refetch", async () => {
		const { result, change, refetch } = await renderUpdate();

		await change("impression", undefined);
		await refetch(changedElsewhere);

		expect(result.current.details.impression).toBeUndefined();
		expect(result.current.read()).toMatchObject({
			request: { impression: null },
		});
	});

	it("leaves the rating out for a session without one", async () => {
		const { result, change } = await renderUpdate(
			finished({ impression: null }),
		);

		await change("impression", 3);
		await change("impression", undefined);

		expect(result.current.read()).toEqual({
			kind: "update",
			request: { id: "legs", name: "Legs", notes: "Easy" },
		});
	});

	it.each(["", "  "])("requires a name instead of %j", async (name) => {
		const { result, change } = await renderUpdate();

		await change("name", name);

		expect(result.current.read()).toEqual({
			kind: "invalid",
			errors: { name: "required" },
		});
	});

	it("sends the name trimmed", async () => {
		const { result, change } = await renderUpdate();

		await change("name", "  Push A ");

		expect(result.current.details.name).toBe("  Push A ");
		expect(result.current.read()).toMatchObject({
			request: { name: "Push A" },
		});
	});

	describe("times", () => {
		const at = (time: string) => new Date(`2026-03-10T${time}`);
		const text = (time: string) => ({ date: "2026-03-10", time });

		it.each([
			{ session: "ran within one minute", end: at("09:00:40") },
			{ session: "ended the moment it started", end: at("09:00:05") },
		])(
			"saves other changes to a session that $session, without its times",
			async ({ end }) => {
				const { result, change } = await renderUpdate(
					finished({ endTime: end }),
				);

				await change("notes", "Short one");

				expect(result.current.read()).toEqual({
					kind: "update",
					request: {
						id: "legs",
						name: "Legs",
						notes: "Short one",
						impression: 2,
					},
				});
			},
		);

		it.each([
			{ side: "start", sent: { startTime: at("08:59").getTime() } },
			{ side: "end", sent: { endTime: at("08:59").getTime() } },
		] as const)("sends only an edited $side", async ({ side, sent }) => {
			const { result, change } = await renderUpdate(
				finished({ startTime: at("08:30:05") }),
			);

			await change(side, text("08:59"));

			expect(result.current.read()).toEqual({
				kind: "update",
				request: {
					id: "legs",
					name: "Legs",
					notes: "Easy",
					impression: 2,
					...sent,
				},
			});
		});

		it.each([
			// Before the saved 10:00:40, though both read 10:00.
			{ side: "start", time: "10:00", kind: "update" },
			{ side: "start", time: "10:01", kind: "invalid" },
			// Before the saved 09:00:05, though both read 09:00.
			{ side: "end", time: "09:00", kind: "invalid" },
			{ side: "end", time: "09:01", kind: "update" },
		] as const)(
			"checks a $side at $time against the other side's seconds: $kind",
			async ({ side, time, kind }) => {
				const { result, change } = await renderUpdate();

				await change(side, text(time));

				const read = result.current.read();
				expect(read.kind).toBe(kind);
				if (read.kind === "invalid") {
					expect(read.errors).toEqual({ end: "notAfterStart" });
				}
			},
		);

		it.each([
			{ entry: "a cleared start", side: "start", value: undefined },
			{ entry: "a partial start", side: "start", value: text("") },
			{ entry: "an invalid start", side: "start", value: new Date(Number.NaN) },
			{ entry: "a cleared end", side: "end", value: undefined },
			{ entry: "a partial end", side: "end", value: text("") },
			{ entry: "an invalid end", side: "end", value: new Date(Number.NaN) },
		] as const)(
			"requires a time instead of $entry",
			async ({ side, value }) => {
				const { result, change } = await renderUpdate();

				await change(side, value);

				expect(result.current.changed).toBe(true);
				expect(result.current.details[side].value).toBeUndefined();
				expect(result.current.read()).toEqual({
					kind: "invalid",
					errors: { [side]: "required" },
				});
			},
		);

		it.each([
			{ entry: "a time alone", value: { date: "", time: "10:00" } },
			{ entry: "a date alone", value: text("") },
			{ entry: "an invalid date", value: new Date(Number.NaN) },
		])(
			"calls $entry incomplete as the end of an unfinished session",
			async ({ value }) => {
				const { result, change } = await renderUpdate(
					finished({ endTime: null }),
				);

				await change("end", value);

				expect(result.current.changed).toBe(true);
				expect(result.current.read()).toEqual({
					kind: "invalid",
					errors: { end: "incomplete" },
				});
			},
		);

		it("leaves a blank end out for an unfinished session", async () => {
			const { result, change } = await renderUpdate(
				finished({ endTime: null }),
			);

			await change("end", text("10:00"));
			await change("end", { date: "", time: "" });

			expect(result.current.changed).toBe(false);
			expect(result.current.read()).toEqual({
				kind: "update",
				request: { id: "legs", name: "Legs", notes: "Easy", impression: 2 },
			});
		});

		it.each(["start", "end"] as const)(
			"rejects a %s year of 0000-0099, which would be saved as 19xx",
			async (side) => {
				const { result, change } = await renderUpdate();

				for (const year of ["0000", "0026", "0099"]) {
					await change(side, { date: `${year}-03-10`, time: "09:00" });

					expect(result.current.details[side].value).toBeUndefined();
					expect(result.current.read()).toEqual({
						kind: "invalid",
						errors: { [side]: "wrongYear" },
					});
				}
			},
		);

		it("calls a wrong year what it is on the end of an unfinished session", async () => {
			const { result, change } = await renderUpdate(
				finished({ endTime: null }),
			);

			await change("end", { date: "0026-03-10", time: "10:00" });

			expect(result.current.read()).toEqual({
				kind: "invalid",
				errors: { end: "wrongYear" },
			});
		});

		it("keeps the text of a year that is still being typed", async () => {
			const { result, change } = await renderUpdate();

			await change("start", { date: "0002-03-10", time: "09:00" });

			expect(result.current.details.start).toMatchObject({
				date: "0002-03-10",
				time: "09:00",
			});
		});
	});

	it("returns every error at once", async () => {
		const { result, change } = await renderUpdate();

		await change("name", "");
		await change("start", undefined);
		await change("end", undefined);

		expect(result.current.read()).toEqual({
			kind: "invalid",
			errors: { name: "required", start: "required", end: "required" },
		});
	});

	it("drops the draft on reset", async () => {
		const { result, change, reset } = await renderUpdate();
		await change("name", "My name");
		await change("impression", undefined);
		await change("end", undefined);

		await reset();

		expect(result.current.changed).toBe(false);
		expect(result.current.read()).toEqual({
			kind: "update",
			request: { id: "legs", name: "Legs", notes: "Easy", impression: 2 },
		});
	});
});

describe("useSessionDetails for a new session", () => {
	const START = new Date("2026-03-10T09:00:42.500");
	const later = new Date("2026-03-10T10:00");

	afterEach(() => {
		vi.useRealTimers();
	});

	async function renderCreate(defaultStartDate?: Date) {
		const { result, rerender, act } = await renderHook(
			(start: Date | undefined = defaultStartDate) =>
				useSessionDetails(undefined, start),
		);
		return {
			result,
			rerender,
			change: (...change: Parameters<typeof result.current.change>) =>
				act(() => result.current.change(...change)),
			reset: () => act(() => result.current.reset()),
		};
	}

	it("sends the exact default start, and neither an end nor a rating", async () => {
		const { result, change } = await renderCreate(START);
		expect(result.current.changed).toBe(false);

		await change("name", " Legs ");
		await change("impression", 3);
		await change("impression", undefined);

		expect(result.current.read()).toEqual({
			kind: "create",
			request: { name: "Legs", notes: "", startTime: START.getTime() },
		});
	});

	it("sends everything entered", async () => {
		const { result, change } = await renderCreate(START);

		await change("name", "Legs");
		await change("notes", "Easy");
		await change("impression", 3);
		await change("start", new Date("2026-03-10T08:00"));
		await change("end", later);

		expect(result.current.read()).toEqual({
			kind: "create",
			request: {
				name: "Legs",
				notes: "Easy",
				impression: 3,
				startTime: new Date("2026-03-10T08:00").getTime(),
				endTime: later.getTime(),
			},
		});
	});

	it.each(["", "  "])("requires a name instead of %j", async (name) => {
		const { result, change } = await renderCreate(START);

		await change("name", name);

		expect(result.current.read()).toEqual({
			kind: "invalid",
			errors: { name: "required" },
		});
	});

	it.each([
		{
			entry: "a cleared start",
			side: "start",
			value: undefined,
			error: "required",
		},
		{
			entry: "an end before the default start",
			side: "end",
			value: new Date("2026-03-10T09:00"),
			error: "notAfterStart",
		},
		{
			entry: "an invalid end",
			side: "end",
			value: new Date(Number.NaN),
			error: "incomplete",
		},
	] as const)("rejects $entry", async ({ side, value, error }) => {
		const { result, change } = await renderCreate(START);
		await change("name", "Legs");

		await change(side, value);

		expect(result.current.read()).toEqual({
			kind: "invalid",
			errors: { [side]: error },
		});
	});

	it("starts when it was last reset, without a default start", async () => {
		vi.useFakeTimers({ now: START, toFake: ["Date"] });
		const { result, change, reset } = await renderCreate();
		expect(result.current.details.start.value).toEqual(START);
		await change("name", "Legs");
		await change("start", undefined);

		vi.setSystemTime(later);
		await reset();

		expect(result.current.changed).toBe(false);
		expect(result.current.details).toMatchObject({
			name: "",
			start: { date: "2026-03-10", time: "10:00", value: later },
		});
	});

	it("takes a new default start on reset, which is when `reset` changes", async () => {
		const { result, change, rerender, reset } = await renderCreate(START);
		const { reset: first } = result.current;
		await change("name", "Legs");
		expect(result.current.reset).toBe(first);

		await rerender(later);
		expect(result.current.reset).not.toBe(first);
		await reset();

		expect(result.current.details.start.value).toEqual(later);
	});
});
