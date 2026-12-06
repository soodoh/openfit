import { useCallback, useEffect, useRef, useState } from "react";
import { triggerRestTimerAlerts } from "@/lib/rest-timer-alerts";
import {
	loadRestTimerState,
	type PersistedRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";

const DEFAULT_REST_SECONDS = 90;
const getRemainingSeconds = (endTimeMs: number) =>
	Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000));

export function useWorkoutRest(sessionId: string) {
	const [state, setState] = useState<PersistedRestTimerState>(
		() =>
			loadRestTimerState(sessionId) ?? {
				endTimeMs: null,
				totalSeconds: DEFAULT_REST_SECONDS,
				muted: false,
			},
	);
	const stateRef = useRef(state);
	const [display, setDisplay] = useState(() =>
		state.endTimeMs === null ? 0 : getRemainingSeconds(state.endTimeMs),
	);
	const [completion, setCompletion] = useState(0);
	const persist = useCallback(
		(next: PersistedRestTimerState) => {
			stateRef.current = next;
			saveRestTimerState(sessionId, next);
			setState(next);
		},
		[sessionId],
	);
	const complete = useCallback(
		(current: PersistedRestTimerState) => {
			persist({ ...current, status: "done", endTimeMs: null });
			setCompletion((value) => value + 1);
			triggerRestTimerAlerts({ muted: current.muted });
		},
		[persist],
	);
	const endTimeMs = state.endTimeMs;
	useEffect(() => {
		if (endTimeMs === null) return;
		const tick = () => {
			const current = stateRef.current;
			if (current.endTimeMs !== endTimeMs) return;
			const seconds = getRemainingSeconds(endTimeMs);
			setDisplay(seconds);
			if (seconds === 0) {
				clearInterval(interval);
				complete(current);
			}
		};
		const interval = setInterval(tick, 200);
		tick();
		return () => clearInterval(interval);
	}, [complete, endTimeMs]);
	const status = endTimeMs !== null ? "running" : (state.status ?? "ready");
	const seconds =
		endTimeMs !== null
			? display
			: status === "paused"
				? (state.remainingSeconds ?? 0)
				: status === "ready"
					? state.totalSeconds
					: 0;
	const setRunning = useCallback(
		(remaining: number, total: number, muted: boolean) => {
			setDisplay(remaining);
			persist({
				endTimeMs: Date.now() + remaining * 1000,
				totalSeconds: total,
				status: "running",
				muted,
			});
		},
		[persist],
	);
	const start = useCallback(
		(duration: number) => {
			if (duration > 0) setRunning(duration, duration, stateRef.current.muted);
		},
		[setRunning],
	);
	return {
		start,
		status,
		seconds,
		completion,
		muted: state.muted,
		toggleMute: () => persist({ ...state, muted: !state.muted }),
		toggle: () => {
			if (endTimeMs !== null) {
				const remainingSeconds = getRemainingSeconds(endTimeMs);
				if (remainingSeconds === 0) complete(state);
				else
					persist({
						...state,
						endTimeMs: null,
						status: "paused",
						remainingSeconds,
					});
			} else {
				setRunning(
					status === "paused" ? seconds : state.totalSeconds,
					state.totalSeconds,
					state.muted,
				);
			}
		},
		adjust: (delta: number) => {
			const totalSeconds = Math.max(1, state.totalSeconds + delta);
			const remaining = Math.max(
				0,
				(endTimeMs ? getRemainingSeconds(endTimeMs) : seconds) + delta,
			);
			if (status === "running") {
				if (remaining > 0) setRunning(remaining, totalSeconds, state.muted);
				else complete({ ...state, totalSeconds });
			} else if (status === "paused" && remaining > 0) {
				persist({ ...state, totalSeconds, remainingSeconds: remaining });
			} else {
				persist({ ...state, totalSeconds, status: "ready" });
			}
		},
		reset: () => persist({ ...state, endTimeMs: null, status: "ready" }),
		skip: () => persist({ ...state, endTimeMs: null, status: "skipped" }),
	};
}

export type WorkoutRest = ReturnType<typeof useWorkoutRest>;
