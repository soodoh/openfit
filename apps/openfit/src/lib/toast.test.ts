import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getToastsServerSnapshot,
	getToastsSnapshot,
	subscribeToasts,
	toast,
} from "./toast";

describe("toast store", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		toast.clear();
	});

	afterEach(() => {
		toast.clear();
		vi.useRealTimers();
	});

	it("adds info, success, error, and custom toasts and notifies subscribers", () => {
		const listener = vi.fn();
		const unsubscribe = subscribeToasts(listener);

		const infoId = toast.info("Heads up");
		const successId = toast.success({
			title: "Saved",
			description: "Changes synced",
		});
		const errorId = toast.error("Something broke");
		const customId = toast.show({ title: "Custom" });

		expect(listener).toHaveBeenCalledTimes(4);
		expect(getToastsSnapshot()).toEqual([
			{
				id: infoId,
				title: "Heads up",
				description: undefined,
				variant: "default",
				action: undefined,
				duration: 5000,
			},
			{
				id: successId,
				title: "Saved",
				description: "Changes synced",
				variant: "success",
				action: undefined,
				duration: 5000,
			},
			{
				id: errorId,
				title: "Something broke",
				description: undefined,
				variant: "destructive",
				action: undefined,
				duration: 5000,
			},
			{
				id: customId,
				title: "Custom",
				description: undefined,
				variant: "default",
				action: undefined,
				duration: 5000,
			},
		]);

		unsubscribe();
		toast.info("After unsubscribe");
		expect(listener).toHaveBeenCalledTimes(4);
	});

	it("auto-dismisses toasts after their duration and skips timer for non-positive duration", () => {
		toast.info({ title: "Temporary", duration: 1500 });
		toast.info({ title: "Persistent", duration: 0 });

		expect(getToastsSnapshot()).toHaveLength(2);

		vi.advanceTimersByTime(1499);
		expect(getToastsSnapshot()).toHaveLength(2);

		vi.advanceTimersByTime(1);
		expect(getToastsSnapshot().map((item) => item.title)).toEqual([
			"Persistent",
		]);
	});

	it("dismisses a specific toast, ignores missing ids, and clears all toasts", () => {
		const listener = vi.fn();
		const unsubscribe = subscribeToasts(listener);

		const firstId = toast.info("First");
		const secondId = toast.success("Second");
		listener.mockClear();

		toast.dismiss("non-existent");
		expect(listener).not.toHaveBeenCalled();

		toast.dismiss(firstId);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(getToastsSnapshot().map((item) => item.id)).toEqual([secondId]);

		toast.clear();
		expect(listener).toHaveBeenCalledTimes(2);
		expect(getToastsSnapshot()).toEqual([]);

		// Calling clear on empty store does not emit again
		toast.clear();
		expect(listener).toHaveBeenCalledTimes(2);

		unsubscribe();
	});

	it("caps concurrent toasts at 5 and drops the oldest toast with its timer", () => {
		for (let i = 1; i <= 6; i += 1) {
			toast.info({ title: `Toast ${i}`, duration: 2000 });
		}

		expect(getToastsSnapshot().map((item) => item.title)).toEqual([
			"Toast 2",
			"Toast 3",
			"Toast 4",
			"Toast 5",
			"Toast 6",
		]);
	});

	it("provides a stable empty server snapshot", () => {
		expect(getToastsServerSnapshot()).toEqual([]);
		expect(getToastsServerSnapshot()).toBe(getToastsServerSnapshot());
	});
});
