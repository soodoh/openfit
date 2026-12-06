const STORAGE_KEY_PREFIX = "openfit:rest-timer:";

export type PersistedRestTimerState = {
	endTimeMs: number | null;
	totalSeconds: number;
	muted: boolean;
	status?: "ready" | "running" | "paused" | "done" | "skipped";
	remainingSeconds?: number;
};

export function getRestTimerStorageKey(sessionId: string): string {
	return `${STORAGE_KEY_PREFIX}${sessionId}`;
}

export function formatRestSeconds(seconds: number): string {
	const safeSeconds = Math.max(0, Math.floor(seconds));
	const minutes = Math.floor(safeSeconds / 60);
	const remainingSeconds = safeSeconds % 60;
	return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getSessionStorage(): Storage | undefined {
	try {
		return globalThis.sessionStorage;
	} catch {
		return undefined;
	}
}

export function clearRestTimerState(sessionId: string): void {
	const storage = getSessionStorage();
	if (!storage) {
		return;
	}
	try {
		storage.removeItem(getRestTimerStorageKey(sessionId));
	} catch {
		// Ignore storage access errors
	}
}

export function saveRestTimerState(
	sessionId: string,
	state: PersistedRestTimerState,
): void {
	if (state.endTimeMs === null && !state.muted && !state.status) {
		clearRestTimerState(sessionId);
		return;
	}
	const storage = getSessionStorage();
	if (!storage) {
		return;
	}
	try {
		storage.setItem(getRestTimerStorageKey(sessionId), JSON.stringify(state));
	} catch {
		// Ignore storage write errors (e.g. quota exceeded or private mode)
	}
}

export function loadRestTimerState(
	sessionId: string,
	nowMs: number = Date.now(),
): PersistedRestTimerState | null {
	const storage = getSessionStorage();
	if (!storage) {
		return null;
	}
	let raw: string | null;
	try {
		raw = storage.getItem(getRestTimerStorageKey(sessionId));
	} catch {
		return null;
	}
	if (!raw) {
		return null;
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") {
			clearRestTimerState(sessionId);
			return null;
		}
		const record = parsed as Record<string, unknown>;
		const totalSeconds = record.totalSeconds;
		const endTimeMs = record.endTimeMs;
		const muted = Boolean(record.muted);
		if (
			typeof totalSeconds !== "number" ||
			!Number.isFinite(totalSeconds) ||
			totalSeconds <= 0
		) {
			clearRestTimerState(sessionId);
			return null;
		}
		if (
			endTimeMs !== null &&
			(typeof endTimeMs !== "number" || !Number.isFinite(endTimeMs))
		) {
			clearRestTimerState(sessionId);
			return null;
		}
		const status = record.status;
		const remainingSeconds = record.remainingSeconds;
		if (
			status === "ready" ||
			status === "done" ||
			status === "skipped" ||
			(status === "paused" &&
				typeof remainingSeconds === "number" &&
				Number.isFinite(remainingSeconds) &&
				remainingSeconds > 0)
		) {
			return {
				endTimeMs: null,
				totalSeconds,
				muted,
				status,
				remainingSeconds:
					typeof remainingSeconds === "number" ? remainingSeconds : undefined,
			};
		}
		if (endTimeMs !== null && endTimeMs <= nowMs) {
			if (status === "running")
				return { endTimeMs: null, totalSeconds, muted, status: "done" };
			if (muted) {
				const nextState: PersistedRestTimerState = {
					endTimeMs: null,
					totalSeconds,
					muted: true,
				};
				saveRestTimerState(sessionId, nextState);
				return nextState;
			}
			clearRestTimerState(sessionId);
			return null;
		}
		return {
			endTimeMs,
			totalSeconds,
			muted,
		};
	} catch {
		clearRestTimerState(sessionId);
		return null;
	}
}
