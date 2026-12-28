import dayjs from "dayjs";
import { useCallback, useState } from "react";
import type {
	CreateSessionInput,
	UpdateSessionInput,
} from "@/lib/contracts/session";
import type { WorkoutSession } from "@/lib/types";
import { DAY_KEY } from "@/lib/workout-logs";

/** A start or end as a form shows it. */
type TimeEntry = {
	/** "YYYY-MM-DD" in local time, "" while blank. */
	date: string;
	/** "HH:mm", "" while blank. */
	time: string;
	/**
	 * The exact saved time while unchanged, else the entered minute. Undefined while
	 * blank, incomplete or in a year that can't be saved.
	 */
	value: Date | undefined;
};

type SessionDetails = {
	name: string;
	notes: string;
	impression: number | undefined;
	start: TimeEntry;
	end: TimeEntry;
};

/** What `change` takes for a time: a picker's date, or both text fields. */
type TimeChange = Date | undefined | { date: string; time: string };

/** The details as `change` takes them. */
type Entries = Omit<SessionDetails, "start" | "end"> & {
	start: TimeChange;
	end: TimeChange;
};

export type SessionDetailsErrors = {
	name?: "required";
	/** "required" is blank or incomplete, "wrongYear" is a year of 0000-0099. */
	start?: "required" | "wrongYear";
	/** "required" is blank or incomplete with a saved end, "incomplete" is partly filled without one. */
	end?: "required" | "incomplete" | "notAfterStart" | "wrongYear";
};

type DetailKey = "name" | "notes" | "impression" | "startTime" | "endTime";
type Invalid = { kind: "invalid"; errors: SessionDetailsErrors };
type Update = {
	kind: "update";
	request: { id: string } & Pick<UpdateSessionInput, DetailKey>;
};
type Create = {
	kind: "create";
	request: Pick<CreateSessionInput, DetailKey>;
};

type SessionDetailsDraft<Ready> = {
	details: SessionDetails;
	/** Whether any detail differs from what is saved now. */
	changed: boolean;
	change: <K extends keyof Entries>(key: K, value: Entries[K]) => void;
	/** What to send, or every error at once. It changes nothing itself. */
	read: () => Invalid | Ready;
	/** Drops what the user entered, and starts a new session's time again. */
	reset: () => void;
};

const MINUTE = 60_000;

const isBlank = (time: TimeChange) =>
	!time || (!(time instanceof Date) && !time.date && !time.time);

/** A year of 0000-0099, which `Date` reads as 1900-1999 when given in parts. */
const hasWrongYear = (date: string) => date.startsWith("00");

function toEntry(time: TimeChange): TimeEntry {
	if (time && !(time instanceof Date)) {
		const { date, time: clock } = time;
		// The text stays as typed: a year being typed isn't the one it parses to.
		const value =
			date && clock && !hasWrongYear(date)
				? dayjs(`${date}T${clock}`)
				: undefined;
		return {
			date,
			time: clock,
			value: value?.isValid() ? value.toDate() : undefined,
		};
	}
	const value = time && dayjs(time);
	if (!value?.isValid()) return { date: "", time: "", value: undefined };
	return {
		date: value.format(DAY_KEY),
		time: value.format("HH:mm"),
		value: new Date(Math.floor(value.valueOf() / MINUTE) * MINUTE),
	};
}

/**
 * Times are compared to the minute, which is all a form can choose. So a time put
 * back counts as unchanged, though the saved one has seconds. An invalid date isn't
 * blank, so it never matches a missing time.
 */
function isSameTime(a: TimeChange, b: TimeChange) {
	const [first, second] = [toEntry(a), toEntry(b)];
	return (
		isBlank(a) === isBlank(b) &&
		first.date === second.date &&
		first.time === second.time
	);
}

const isSame = (key: keyof Entries, a: Entries, b: Entries) =>
	key === "start" || key === "end"
		? isSameTime(a[key], b[key])
		: a[key] === b[key];

/**
 * The details in a form for a session, apart from its body weight
 * (`useSessionBodyWeight`): what to show, whether it changed, and what to send.
 * Each detail follows what is saved until the user changes it, so a refetch keeps
 * what was entered and a save doesn't undo a change made elsewhere.
 *
 * It says what is wrong with an entry by code only; the wording is the form's. A
 * form that can show another session must call `reset` or remount for it.
 */
export function useSessionDetails(
	session: WorkoutSession,
): SessionDetailsDraft<Update>;
export function useSessionDetails(
	/** Left out for a new session. */
	session: WorkoutSession | undefined,
	/** The start of a new session until the user chooses one, instead of now. */
	defaultStartDate?: Date,
): SessionDetailsDraft<Create | Update>;
export function useSessionDetails(
	session: WorkoutSession | undefined,
	defaultStartDate?: Date,
): SessionDetailsDraft<Create | Update> {
	const [newStart, setNewStart] = useState(
		() => defaultStartDate ?? new Date(),
	);
	const savedStart = session ? new Date(session.startTime) : newStart;
	const savedEnd = session?.endTime ? new Date(session.endTime) : undefined;
	const saved: Entries = {
		name: session?.name ?? "",
		notes: session?.notes ?? "",
		impression: session?.impression ?? undefined,
		start: savedStart,
		end: savedEnd,
	};
	// Only what the user changed. A key can hold `undefined`, for a cleared value.
	const [draft, setDraft] = useState<Partial<Entries>>({});
	const entries: Entries = { ...saved, ...draft };
	const { name, notes, impression } = entries;
	const startChanged = !isSame("start", entries, saved);
	const endChanged = !isSame("end", entries, saved);
	// An unchanged time keeps the seconds of the saved one, which an entry drops.
	const start = {
		...toEntry(entries.start),
		...(!startChanged && { value: savedStart }),
	};
	const end = {
		...toEntry(entries.end),
		...(!endChanged && { value: savedEnd }),
	};

	const read = (): Invalid | Create | Update => {
		const errors: SessionDetailsErrors = {};
		if (!name.trim()) errors.name = "required";
		if (!start.value) {
			errors.start = hasWrongYear(start.date) ? "wrongYear" : "required";
		}
		if (!end.value) {
			if (hasWrongYear(end.date)) errors.end = "wrongYear";
			// The API can't clear a saved end, so it can't be saved as blank.
			else if (savedEnd) errors.end = "required";
			else if (!isBlank(entries.end)) errors.end = "incomplete";
		} else if (
			// Saved times that stay as they are don't block other changes: an imported
			// workout can end the moment it starts.
			(startChanged || endChanged) &&
			start.value &&
			end.value <= start.value
		) {
			errors.end = "notAfterStart";
		}
		if (Object.keys(errors).length > 0) return { kind: "invalid", errors };

		const startTime = start.value?.getTime();
		const endTime = end.value?.getTime();
		if (!session) {
			return {
				kind: "create",
				request: { name: name.trim(), notes, impression, startTime, endTime },
			};
		}
		return {
			kind: "update",
			request: {
				id: session.id,
				name: name.trim(),
				notes,
				// `null` clears a saved rating; left out, there is none to change.
				impression: impression ?? (session.impression ? null : undefined),
				startTime: startChanged ? startTime : undefined,
				endTime: endChanged ? endTime : undefined,
			},
		};
	};

	return {
		details: { name, notes, impression, start, end },
		changed: (Object.keys(saved) as Array<keyof Entries>).some(
			(key) => !isSame(key, entries, saved),
		),
		change: (key, value) =>
			setDraft((current) => {
				const next = { ...current, [key]: value };
				// A value that matches what is saved keeps following it.
				if (isSame(key, { ...saved, ...next }, saved)) delete next[key];
				return next;
			}),
		read,
		reset: useCallback(() => {
			setDraft({});
			setNewStart(defaultStartDate ?? new Date());
		}, [defaultStartDate]),
	};
}

export default useSessionDetails;
