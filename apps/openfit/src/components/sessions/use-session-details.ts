import { useCallback, useState } from "react";
import type { WorkoutSession } from "@/lib/types";

type SessionDetails = {
	name: string;
	notes: string;
	impression: number | undefined;
	startTime: Date | undefined;
	endTime: Date | undefined;
};

/**
 * Dates are compared to the minute, which is all a picker can choose. So a time
 * put back counts as unchanged, though the saved one has seconds.
 */
const comparable = (value: unknown) =>
	value instanceof Date ? Math.floor(value.getTime() / 60_000) : value;
const isSame = (a: unknown, b: unknown) => comparable(a) === comparable(b);

/**
 * The details in a form with a session's details, apart from its body weight
 * (`useSessionBodyWeight`). Each follows what is saved until the user changes it,
 * so a refetch keeps what was entered and a save doesn't undo a change made
 * elsewhere.
 */
export function useSessionDetails(
	/** Left out for a new session. */
	session: WorkoutSession | undefined,
	/** The start time of a new session until the user chooses one. */
	newStartTime: Date,
) {
	const saved: SessionDetails = {
		name: session?.name ?? "",
		notes: session?.notes ?? "",
		impression: session?.impression ?? undefined,
		startTime: session ? new Date(session.startTime) : newStartTime,
		endTime: session?.endTime ? new Date(session.endTime) : undefined,
	};
	// Only what the user changed. A key can hold `undefined`, for a cleared value.
	const [draft, setDraft] = useState<Partial<SessionDetails>>({});
	const details: SessionDetails = { ...saved, ...draft };

	return {
		details,
		/** Whether any detail differs from what is saved. */
		changed: (Object.keys(saved) as Array<keyof SessionDetails>).some(
			(key) => !isSame(details[key], saved[key]),
		),
		change: <K extends keyof SessionDetails>(
			key: K,
			value: SessionDetails[K],
		) =>
			setDraft((current) => {
				const next = { ...current, [key]: value };
				// A value that matches what is saved keeps following it.
				if (isSame(value, saved[key])) delete next[key];
				return next;
			}),
		/** Drops what the user entered. */
		reset: useCallback(() => setDraft({}), []),
	} as const;
}

export default useSessionDetails;
