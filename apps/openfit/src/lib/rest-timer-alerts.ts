type WebkitAudioGlobal = typeof globalThis & {
	webkitAudioContext?: typeof AudioContext;
};

export function playRestTimerChime(): void {
	try {
		const AudioContextCtor =
			globalThis.AudioContext ??
			(globalThis as WebkitAudioGlobal).webkitAudioContext;
		if (!AudioContextCtor) {
			return;
		}
		const audioContext = new AudioContextCtor();
		const now = audioContext.currentTime;
		const notes = [
			{ frequency: 587.33, startOffset: 0, duration: 0.18 },
			{ frequency: 880, startOffset: 0.16, duration: 0.28 },
		];
		for (const [index, note] of notes.entries()) {
			const oscillator = audioContext.createOscillator();
			const gainNode = audioContext.createGain();
			oscillator.type = "sine";
			oscillator.frequency.setValueAtTime(
				note.frequency,
				now + note.startOffset,
			);

			gainNode.gain.setValueAtTime(0.0001, now + note.startOffset);
			gainNode.gain.exponentialRampToValueAtTime(
				0.18,
				now + note.startOffset + 0.02,
			);
			gainNode.gain.exponentialRampToValueAtTime(
				0.0001,
				now + note.startOffset + note.duration,
			);

			oscillator.connect(gainNode);
			gainNode.connect(audioContext.destination);

			if (index === notes.length - 1) {
				oscillator.onended = () => {
					void audioContext.close?.();
				};
			}

			oscillator.start(now + note.startOffset);
			oscillator.stop(now + note.startOffset + note.duration);
		}
	} catch {
		// Ignore environments without Web Audio support or blocked audio playback
	}
}

export function vibrateRestTimer(): void {
	try {
		if (
			typeof globalThis.navigator !== "undefined" &&
			typeof globalThis.navigator.vibrate === "function"
		) {
			globalThis.navigator.vibrate([200, 100, 200]);
		}
	} catch {
		// Ignore vibration errors
	}
}

export function getNotificationPermission():
	| NotificationPermission
	| "unsupported" {
	if (typeof globalThis.Notification === "undefined") {
		return "unsupported";
	}
	return globalThis.Notification.permission;
}

export async function requestNotificationPermission(): Promise<
	NotificationPermission | "unsupported"
> {
	if (
		typeof globalThis.Notification === "undefined" ||
		typeof globalThis.Notification.requestPermission !== "function"
	) {
		return "unsupported";
	}
	try {
		return await globalThis.Notification.requestPermission();
	} catch {
		return globalThis.Notification.permission;
	}
}

export function sendRestTimerNotification(): void {
	try {
		if (
			typeof globalThis.Notification !== "undefined" &&
			globalThis.Notification.permission === "granted"
		) {
			new globalThis.Notification("Rest Complete", {
				body: "Time for your next set!",
				tag: "openfit-rest-timer",
			});
		}
	} catch {
		// Ignore notification errors
	}
}

export function triggerRestTimerAlerts({ muted }: { muted: boolean }): void {
	if (muted) {
		return;
	}
	playRestTimerChime();
	vibrateRestTimer();
	sendRestTimerNotification();
}
