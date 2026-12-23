import { useState } from "react";

/**
 * Tracks a value the user can change again while an earlier save of it is still in flight.
 *
 * A success also supersedes every older save, so one confirmed late can't replace a newer
 * value. A failure drops only its own change. Every `submit` sends a save, so callers skip
 * unchanged values themselves. `save` must report failure by rejecting, not by throwing.
 *
 * In the render pass where `source` changes, the hook still returns `latest` for the old
 * source, and React re-renders at once with the new one. A caller can use that pass to tell
 * whether its own draft was unedited.
 */
export function useOverlappingSaves<Value>({
	source,
	save,
	onSaved,
	onError,
}: {
	/** The value from the query data. Compared by identity. */
	source: Value;
	save: (next: Value) => Promise<unknown>;
	onSaved: () => void;
	onError: (error: unknown) => void;
}): {
	/** The newest change in flight, or the value last known to be saved. */
	latest: Value;
	isSaving: boolean;
	submit: (next: Value) => void;
} {
	const [state, setState] = useState<{
		source: Value;
		saved: Value;
		/** Oldest first. Wrapped, so equal values stay distinct entries. */
		saving: { value: Value }[];
	}>({ source, saved: source, saving: [] });
	if (source !== state.source) setState({ ...state, source, saved: source });

	const submit = (next: Value) => {
		const entry = { value: next };
		setState((current) => ({ ...current, saving: [...current.saving, entry] }));
		save(next).then(
			() => {
				setState((current) => {
					const index = current.saving.indexOf(entry);
					// A newer save has already succeeded and superseded this one.
					if (index === -1) return current;
					return {
						...current,
						saved: next,
						saving: current.saving.slice(index + 1),
					};
				});
				onSaved();
			},
			(error: unknown) => {
				setState((current) => ({
					...current,
					saving: current.saving.filter((item) => item !== entry),
				}));
				onError(error);
			},
		);
	};

	const newest = state.saving.at(-1);
	return {
		latest: newest ? newest.value : state.saved,
		isSaving: newest !== undefined,
		submit,
	};
}
