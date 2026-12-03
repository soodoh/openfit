import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getNotificationPermission,
	playRestTimerChime,
	requestNotificationPermission,
	sendRestTimerNotification,
	triggerRestTimerAlerts,
	vibrateRestTimer,
} from "./rest-timer-alerts";

function setGlobal(key: string, value: unknown) {
	Object.defineProperty(globalThis, key, {
		configurable: true,
		writable: true,
		value,
	});
}

describe("rest-timer-alerts", () => {
	const originalAudioContext = Object.getOwnPropertyDescriptor(
		globalThis,
		"AudioContext",
	);
	const originalWebkitAudioContext = Object.getOwnPropertyDescriptor(
		globalThis,
		"webkitAudioContext",
	);
	const originalNotification = Object.getOwnPropertyDescriptor(
		globalThis,
		"Notification",
	);
	const originalNavigator = Object.getOwnPropertyDescriptor(
		globalThis,
		"navigator",
	);

	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		const restore = (
			key: string,
			descriptor: PropertyDescriptor | undefined,
		) => {
			if (descriptor) {
				Object.defineProperty(globalThis, key, descriptor);
			} else {
				delete (globalThis as Record<string, unknown>)[key];
			}
		};
		restore("AudioContext", originalAudioContext);
		restore("webkitAudioContext", originalWebkitAudioContext);
		restore("Notification", originalNotification);
		restore("navigator", originalNavigator);
	});

	function createMockAudioContextClass() {
		const oscillators: Array<{
			type: string;
			frequency: { setValueAtTime: ReturnType<typeof vi.fn> };
			connect: ReturnType<typeof vi.fn>;
			start: ReturnType<typeof vi.fn>;
			stop: ReturnType<typeof vi.fn>;
			onended: (() => void) | null;
		}> = [];
		const close = vi.fn().mockResolvedValue(undefined);
		const createGain = vi.fn(() => ({
			gain: {
				setValueAtTime: vi.fn(),
				exponentialRampToValueAtTime: vi.fn(),
			},
			connect: vi.fn(),
		}));
		const createOscillator = vi.fn(() => {
			const osc = {
				type: "sine",
				frequency: { setValueAtTime: vi.fn() },
				connect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null as (() => void) | null,
			};
			oscillators.push(osc);
			return osc;
		});

		class MockAudioContext {
			currentTime = 1;
			destination = {};
			createOscillator = createOscillator;
			createGain = createGain;
			close = close;
		}

		return { MockAudioContext, oscillators, close, createOscillator };
	}

	it("plays a two-tone chime with AudioContext and closes on completion", () => {
		const { MockAudioContext, oscillators, close, createOscillator } =
			createMockAudioContextClass();
		setGlobal("AudioContext", MockAudioContext);

		playRestTimerChime();

		expect(createOscillator).toHaveBeenCalledTimes(2);
		expect(oscillators[0]?.start).toHaveBeenCalledTimes(1);
		expect(oscillators[1]?.stop).toHaveBeenCalledTimes(1);
		oscillators[1]?.onended?.();
		expect(close).toHaveBeenCalledTimes(1);
	});

	it("falls back to webkitAudioContext and handles missing or throwing audio safely", () => {
		const { MockAudioContext, createOscillator } =
			createMockAudioContextClass();
		setGlobal("AudioContext", undefined);
		setGlobal("webkitAudioContext", MockAudioContext);

		playRestTimerChime();
		expect(createOscillator).toHaveBeenCalledTimes(2);

		setGlobal("webkitAudioContext", undefined);
		expect(() => playRestTimerChime()).not.toThrow();

		setGlobal(
			"AudioContext",
			class BrokenAudioContext {
				constructor() {
					throw new Error("Audio blocked");
				}
			},
		);
		expect(() => playRestTimerChime()).not.toThrow();
	});

	it("triggers vibration when supported and ignores missing or failing vibrate", () => {
		const vibrate = vi.fn();
		setGlobal("navigator", { vibrate });

		vibrateRestTimer();
		expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);

		setGlobal("navigator", {});
		expect(() => vibrateRestTimer()).not.toThrow();

		setGlobal("navigator", {
			vibrate: () => {
				throw new Error("vibrate error");
			},
		});
		expect(() => vibrateRestTimer()).not.toThrow();
	});

	it("reads and requests Notification permission safely", async () => {
		setGlobal("Notification", undefined);
		expect(getNotificationPermission()).toBe("unsupported");
		expect(await requestNotificationPermission()).toBe("unsupported");

		const requestPermission = vi.fn().mockResolvedValue("granted");
		setGlobal("Notification", {
			permission: "default",
			requestPermission,
		});
		expect(getNotificationPermission()).toBe("default");
		expect(await requestNotificationPermission()).toBe("granted");
		expect(requestPermission).toHaveBeenCalledTimes(1);

		setGlobal("Notification", {
			permission: "denied",
			requestPermission: vi.fn().mockRejectedValue(new Error("denied")),
		});
		expect(await requestNotificationPermission()).toBe("denied");
	});

	it("sends a notification only when permission is granted", () => {
		const created: Array<{ title: string; options: unknown }> = [];
		class MockNotification {
			static permission: NotificationPermission = "default";
			constructor(title: string, options?: NotificationOptions) {
				created.push({ title, options });
			}
		}
		setGlobal("Notification", MockNotification);

		sendRestTimerNotification();
		expect(created).toHaveLength(0);

		MockNotification.permission = "granted";
		sendRestTimerNotification();
		expect(created).toEqual([
			{
				title: "Rest Complete",
				options: {
					body: "Time for your next set!",
					tag: "openfit-rest-timer",
				},
			},
		]);

		setGlobal(
			"Notification",
			class ThrowingNotification {
				static permission: NotificationPermission = "granted";
				constructor() {
					throw new Error("notification failed");
				}
			},
		);
		expect(() => sendRestTimerNotification()).not.toThrow();
	});

	it("respects muted state in triggerRestTimerAlerts", () => {
		const { MockAudioContext, createOscillator } =
			createMockAudioContextClass();
		const vibrate = vi.fn();
		const notifications: string[] = [];
		class MockNotification {
			static permission: NotificationPermission = "granted";
			constructor(title: string) {
				notifications.push(title);
			}
		}
		setGlobal("AudioContext", MockAudioContext);
		setGlobal("Notification", MockNotification);
		setGlobal("navigator", { vibrate });

		triggerRestTimerAlerts({ muted: true });
		expect(createOscillator).not.toHaveBeenCalled();
		expect(vibrate).not.toHaveBeenCalled();
		expect(notifications).toHaveLength(0);

		triggerRestTimerAlerts({ muted: false });
		expect(createOscillator).toHaveBeenCalledTimes(2);
		expect(vibrate).toHaveBeenCalledWith([200, 100, 200]);
		expect(notifications).toEqual(["Rest Complete"]);
	});
});
