import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearRestTimerState,
	formatRestSeconds,
	getRestTimerStorageKey,
	loadRestTimerState,
	saveRestTimerState,
} from "./rest-timer-storage";

function createMockStorage(): Storage {
	const store = new Map<string, string>();
	return {
		get length() {
			return store.size;
		},
		clear() {
			store.clear();
		},
		getItem(key: string) {
			return store.get(key) ?? null;
		},
		key(index: number) {
			return Array.from(store.keys())[index] ?? null;
		},
		removeItem(key: string) {
			store.delete(key);
		},
		setItem(key: string, value: string) {
			store.set(key, value);
		},
	};
}

describe("rest-timer-storage", () => {
	const originalSessionStorageDescriptor = Object.getOwnPropertyDescriptor(
		globalThis,
		"sessionStorage",
	);
	let mockStorage: Storage;

	beforeEach(() => {
		mockStorage = createMockStorage();
		Object.defineProperty(globalThis, "sessionStorage", {
			configurable: true,
			writable: true,
			value: mockStorage,
		});
	});

	afterEach(() => {
		if (originalSessionStorageDescriptor) {
			Object.defineProperty(
				globalThis,
				"sessionStorage",
				originalSessionStorageDescriptor,
			);
		} else {
			delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
		}
		vi.restoreAllMocks();
	});

	it("formats rest durations in m:ss format", () => {
		expect(formatRestSeconds(0)).toBe("0:00");
		expect(formatRestSeconds(30)).toBe("0:30");
		expect(formatRestSeconds(75)).toBe("1:15");
		expect(formatRestSeconds(120)).toBe("2:00");
		expect(formatRestSeconds(3665)).toBe("61:05");
		expect(formatRestSeconds(-10)).toBe("0:00");
	});

	it("saves, loads, and clears active rest timer state by session id", () => {
		const nowMs = 1_700_000_000_000;
		const endTimeMs = nowMs + 90_000;

		saveRestTimerState("session-1", {
			endTimeMs,
			totalSeconds: 90,
			muted: false,
		});

		expect(mockStorage.getItem(getRestTimerStorageKey("session-1"))).not.toBe(
			null,
		);
		expect(loadRestTimerState("session-1", nowMs)).toEqual({
			endTimeMs,
			totalSeconds: 90,
			muted: false,
		});
		expect(loadRestTimerState("session-2", nowMs)).toBeNull();

		clearRestTimerState("session-1");
		expect(loadRestTimerState("session-1", nowMs)).toBeNull();
	});

	it("clears storage when saving an inactive unmuted timer", () => {
		const nowMs = 1_700_000_000_000;
		saveRestTimerState("session-1", {
			endTimeMs: nowMs + 60_000,
			totalSeconds: 60,
			muted: false,
		});
		saveRestTimerState("session-1", {
			endTimeMs: null,
			totalSeconds: 60,
			muted: false,
		});

		expect(mockStorage.getItem(getRestTimerStorageKey("session-1"))).toBeNull();
	});

	it("preserves muted preference when timer is inactive", () => {
		saveRestTimerState("session-1", {
			endTimeMs: null,
			totalSeconds: 90,
			muted: true,
		});

		expect(loadRestTimerState("session-1", 1_700_000_000_000)).toEqual({
			endTimeMs: null,
			totalSeconds: 90,
			muted: true,
		});
	});

	it("clears expired unmuted timers gracefully on load", () => {
		const nowMs = 1_700_000_100_000;
		saveRestTimerState("session-1", {
			endTimeMs: nowMs - 1000,
			totalSeconds: 90,
			muted: false,
		});

		expect(loadRestTimerState("session-1", nowMs)).toBeNull();
		expect(mockStorage.getItem(getRestTimerStorageKey("session-1"))).toBeNull();
	});

	it("clears expired countdown while preserving mute state on load", () => {
		const nowMs = 1_700_000_100_000;
		saveRestTimerState("session-1", {
			endTimeMs: nowMs - 1000,
			totalSeconds: 90,
			muted: true,
		});

		expect(loadRestTimerState("session-1", nowMs)).toEqual({
			endTimeMs: null,
			totalSeconds: 90,
			muted: true,
		});
		expect(
			JSON.parse(
				mockStorage.getItem(getRestTimerStorageKey("session-1")) ?? "{}",
			),
		).toEqual({
			endTimeMs: null,
			totalSeconds: 90,
			muted: true,
		});
	});

	it("clears corrupted or malformed stored payloads", () => {
		const key = getRestTimerStorageKey("session-1");

		for (const badPayload of [
			"not-json",
			"null",
			JSON.stringify({ totalSeconds: 0, endTimeMs: null, muted: false }),
			JSON.stringify({ totalSeconds: "90", endTimeMs: null, muted: false }),
			JSON.stringify({
				totalSeconds: 90,
				endTimeMs: "invalid",
				muted: false,
			}),
		]) {
			mockStorage.setItem(key, badPayload);
			expect(loadRestTimerState("session-1")).toBeNull();
			expect(mockStorage.getItem(key)).toBeNull();
		}
	});

	it("handles missing or throwing sessionStorage safely", () => {
		Object.defineProperty(globalThis, "sessionStorage", {
			configurable: true,
			writable: true,
			value: undefined,
		});

		expect(() =>
			saveRestTimerState("session-1", {
				endTimeMs: Date.now() + 30_000,
				totalSeconds: 30,
				muted: false,
			}),
		).not.toThrow();
		expect(() => clearRestTimerState("session-1")).not.toThrow();
		expect(loadRestTimerState("session-1")).toBeNull();

		Object.defineProperty(globalThis, "sessionStorage", {
			configurable: true,
			get() {
				throw new Error("Storage blocked");
			},
		});
		expect(loadRestTimerState("session-1")).toBeNull();

		Object.defineProperty(globalThis, "sessionStorage", {
			configurable: true,
			writable: true,
			value: {
				getItem: () => {
					throw new Error("read error");
				},
				setItem: () => {
					throw new Error("quota error");
				},
				removeItem: () => {
					throw new Error("remove error");
				},
			},
		});

		expect(loadRestTimerState("session-1")).toBeNull();
		expect(() =>
			saveRestTimerState("session-1", {
				endTimeMs: Date.now() + 30_000,
				totalSeconds: 30,
				muted: false,
			}),
		).not.toThrow();
		expect(() => clearRestTimerState("session-1")).not.toThrow();
	});
});
