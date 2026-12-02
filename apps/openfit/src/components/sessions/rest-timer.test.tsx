import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { RestTimer } from "./rest-timer";

dayjs.extend(duration);

vi.mock("@/components/ui/dialog", () => ({
	Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
		open ? <div>{children}</div> : null,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/ui/button", () => ({
	Button: ({
		children,
		...props
	}: {
		children: ReactNode;
		[key: string]: unknown;
	}) => <button {...props}>{children}</button>,
}));

function expectDateWithinClickWindow(
	actual: unknown,
	beforeClickMs: number,
	afterClickMs: number,
	offsetSeconds: number,
) {
	expect(actual).toBeInstanceOf(Date);
	const actualMs = (actual as Date).getTime();
	const offsetMs = offsetSeconds * 1000;
	expect(actualMs).toBeGreaterThanOrEqual(beforeClickMs + offsetMs);
	expect(actualMs).toBeLessThanOrEqual(afterClickMs + offsetMs);
}

describe("RestTimer", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-04-08T12:00:00.000Z"));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("renders a finite progress ring when the timer length is zero", async () => {
		const timer = {
			isRunning: false,
			totalSeconds: 0,
			start: vi.fn(),
			pause: vi.fn(),
			restart: vi.fn(),
		};

		const { container } = await render(
			<RestTimer
				open
				setOpen={vi.fn()}
				totalSeconds={0}
				setTotalSeconds={vi.fn()}
				timer={timer}
			/>,
		);

		const progressCircle = container.querySelector("circle[stroke-dasharray]");
		expect(progressCircle).not.toBeNull();
		expect(progressCircle?.getAttribute("stroke-dashoffset")).not.toBe("NaN");
	});

	it("can reset and skip the timer from the dialog controls", async () => {
		const setOpen = vi.fn();
		const setTotalSeconds = vi.fn();
		const restart = vi.fn();
		const timer = {
			isRunning: true,
			totalSeconds: 30,
			start: vi.fn(),
			pause: vi.fn(),
			restart,
		};

		const screen = await render(
			<RestTimer
				open
				setOpen={setOpen}
				totalSeconds={30}
				setTotalSeconds={setTotalSeconds}
				timer={timer}
			/>,
		);

		const beforeResetMs = Date.now();
		await userEvent.click(
			screen.getByRole("button", { name: "Reset rest timer" }),
		);
		const afterResetMs = Date.now();
		await userEvent.click(
			screen.getByRole("button", { name: "Skip rest timer" }),
		);

		expect(restart).toHaveBeenNthCalledWith(1, expect.any(Date), false);
		expectDateWithinClickWindow(
			restart.mock.calls[0]?.[0],
			beforeResetMs,
			afterResetMs,
			30,
		);
		expect(setOpen).toHaveBeenCalledWith(false);
		expect(setTotalSeconds).not.toHaveBeenCalled();
	});

	it("can adjust the timer and start it from the dialog controls", async () => {
		const timer = {
			isRunning: false,
			totalSeconds: 40,
			start: vi.fn(),
			pause: vi.fn(),
			restart: vi.fn(),
		};

		const screen = await render(
			<RestTimer
				open
				setOpen={vi.fn()}
				totalSeconds={40}
				setTotalSeconds={vi.fn()}
				timer={timer}
			/>,
		);

		const beforeDecreaseMs = Date.now();
		await userEvent.click(
			screen.getByRole("button", { name: "Decrease rest timer by 10 seconds" }),
		);
		const afterDecreaseMs = Date.now();

		const beforeIncreaseMs = Date.now();
		await userEvent.click(
			screen.getByRole("button", { name: "Increase rest timer by 10 seconds" }),
		);
		const afterIncreaseMs = Date.now();

		await userEvent.click(
			screen.getByRole("button", { name: "Start rest timer" }),
		);

		expect(timer.restart).toHaveBeenNthCalledWith(1, expect.any(Date), false);
		expectDateWithinClickWindow(
			timer.restart.mock.calls[0]?.[0],
			beforeDecreaseMs,
			afterDecreaseMs,
			30,
		);
		expect(timer.restart).toHaveBeenNthCalledWith(2, expect.any(Date), false);
		expectDateWithinClickWindow(
			timer.restart.mock.calls[1]?.[0],
			beforeIncreaseMs,
			afterIncreaseMs,
			50,
		);
		expect(timer.start).toHaveBeenCalledTimes(1);
	});

	it("pauses the timer when it is already running", async () => {
		const timer = {
			isRunning: true,
			totalSeconds: 40,
			start: vi.fn(),
			pause: vi.fn(),
			restart: vi.fn(),
		};

		const screen = await render(
			<RestTimer
				open
				setOpen={vi.fn()}
				totalSeconds={40}
				setTotalSeconds={vi.fn()}
				timer={timer}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Pause rest timer" }),
		);

		expect(timer.pause).toHaveBeenCalledTimes(1);
		expect(timer.start).not.toHaveBeenCalled();
	});
});
