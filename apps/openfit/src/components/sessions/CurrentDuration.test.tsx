import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CurrentDuration } from "./CurrentDuration";

describe("CurrentDuration", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2026-04-08T12:00:00.000Z"));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("renders the elapsed time and updates on interval", async () => {
		const startTime = "2026-04-08T10:57:57.000Z";
		const screen = await render(<CurrentDuration startTime={startTime} />);

		await expect.element(screen.getByText("Duration")).toBeInTheDocument();
		const timer = screen.getByRole("timer");
		await expect.element(timer).toHaveTextContent("1:02:03");

		await vi.advanceTimersByTimeAsync(1000);

		await expect.element(timer).toHaveTextContent("1:02:04");
		await screen.unmount();
	});

	it("renders a compact inline elapsed timer for the sticky bar", async () => {
		const startTime = "2026-04-08T11:15:30.000Z";
		const screen = await render(
			<CurrentDuration startTime={startTime} compact />,
		);

		await expect.element(screen.getByText("Duration")).not.toBeInTheDocument();
		await expect.element(screen.locator).toHaveTextContent("0:44:30");

		await vi.advanceTimersByTimeAsync(1000);

		await expect.element(screen.locator).toHaveTextContent("0:44:31");
		await screen.unmount();
	});

	it("counts total hours past a day", async () => {
		const startTime = "2026-04-07T09:55:00.000Z";
		const screen = await render(<CurrentDuration startTime={startTime} />);

		await expect
			.element(screen.getByRole("timer"))
			.toHaveTextContent("26:05:00");
		await screen.unmount();
	});
});
