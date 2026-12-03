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
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emitChange(): void {
	for (const listener of listeners) {
		listener();
	}
}

function clearTimer(id: string): void {
	const timer = timers.get(id);
	if (timer !== undefined) {
		clearTimeout(timer);
		timers.delete(id);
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
		clearTimeout(timer);
	}
	timers.clear();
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
	while (updated.length > MAX_TOASTS) {
		const removed = updated.shift();
		if (removed) {
			clearTimer(removed.id);
		}
	}
	toasts = updated;

	if (duration > 0 && Number.isFinite(duration)) {
		const timer = setTimeout(() => {
			dismissToast(id);
		}, duration);
		timers.set(id, timer);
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
