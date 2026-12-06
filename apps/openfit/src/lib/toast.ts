export type ToastVariant = "default" | "success" | "destructive";

export type ToastAction = {
	label: string;
	onClick: () => void | Promise<void>;
};

export type ToastOptions = {
	title: string;
	description?: string;
	variant?: ToastVariant;
	action?: ToastAction;
	duration?: number;
};

export type ToastInput = string | Omit<ToastOptions, "variant">;

export type ToastItem = {
	id: string;
	title: string;
	description?: string;
	variant: ToastVariant;
	action?: ToastAction;
	duration: number;
};

const DEFAULT_TOAST_DURATION = 5000;
const MAX_TOASTS = 5;
const EMPTY_TOASTS: ToastItem[] = [];

type Listener = () => void;

let nextToastId = 0;
let toasts: ToastItem[] = [];
const listeners = new Set<Listener>();
type ToastTimer = {
	remaining: number;
	deadline: number;
	handle?: ReturnType<typeof setTimeout>;
};
const timers = new Map<string, ToastTimer>();
const paused = new Set<string>();

function emitChange(): void {
	for (const listener of listeners) {
		listener();
	}
}

function clearTimer(id: string): void {
	clearTimeout(timers.get(id)?.handle);
	timers.delete(id);
	paused.delete(id);
}

function startTimer(id: string, timer: ToastTimer) {
	timer.deadline = Date.now() + timer.remaining;
	timer.handle = setTimeout(() => dismissToast(id), timer.remaining);
}

export function setToastPaused(id: string, isPaused: boolean): void {
	if (isPaused === paused.has(id)) return;
	const timer = timers.get(id);
	if (isPaused) {
		paused.add(id);
		if (timer) {
			clearTimeout(timer.handle);
			timer.handle = undefined;
			timer.remaining = Math.max(0, timer.deadline - Date.now());
		}
	} else {
		paused.delete(id);
		if (timer) startTimer(id, timer);
	}
}

function normalizeInput(
	input: ToastInput,
	variant: ToastVariant,
): ToastOptions {
	if (typeof input === "string") {
		return { title: input, variant };
	}
	return { ...input, variant };
}

function dismissToast(id: string): void {
	clearTimer(id);
	const nextToasts = toasts.filter((item) => item.id !== id);
	if (nextToasts.length === toasts.length) {
		return;
	}
	toasts = nextToasts;
	emitChange();
}

function clearToasts(): void {
	for (const timer of timers.values()) {
		clearTimeout(timer.handle);
	}
	timers.clear();
	paused.clear();
	if (toasts.length === 0) {
		return;
	}
	toasts = [];
	emitChange();
}

function showToast(options: ToastOptions): string {
	nextToastId += 1;
	const id = `toast-${nextToastId}`;
	const duration = options.duration ?? DEFAULT_TOAST_DURATION;
	const nextItem: ToastItem = {
		id,
		title: options.title,
		description: options.description,
		variant: options.variant ?? "default",
		action: options.action,
		duration,
	};

	const updated = [...toasts, nextItem];
	if (updated.length > MAX_TOASTS) {
		const index = updated.findIndex((item) => !paused.has(item.id));
		const [removed] = updated.splice(index, 1);
		clearTimer(removed.id);
	}
	toasts = updated;

	if (toasts.includes(nextItem) && duration > 0 && Number.isFinite(duration)) {
		const timer = { remaining: duration, deadline: 0 };
		timers.set(id, timer);
		startTimer(id, timer);
	}

	emitChange();
	return id;
}

export function subscribeToasts(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getToastsSnapshot(): ToastItem[] {
	return toasts;
}

export function getToastsServerSnapshot(): ToastItem[] {
	return EMPTY_TOASTS;
}

export const toast = {
	show: showToast,
	info: (input: ToastInput): string =>
		showToast(normalizeInput(input, "default")),
	success: (input: ToastInput): string =>
		showToast(normalizeInput(input, "success")),
	error: (input: ToastInput): string =>
		showToast(normalizeInput(input, "destructive")),
	dismiss: dismissToast,
	clear: clearToasts,
};
