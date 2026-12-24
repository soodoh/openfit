import { act } from "react";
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
		const valueEl = screen.container.querySelector("p.text-base");
		expect(valueEl?.textContent).toBe("1:02:03");

		act(() => {
			vi.advanceTimersByTime(1000);
		});

		const updatedValue = screen.container.querySelector("p.text-base");
		expect(updatedValue?.textContent).toBe("1:02:04");
		await screen.unmount();
	});

	it("renders a compact inline elapsed timer for the sticky bar", async () => {
		const startTime = "2026-04-08T11:15:30.000Z";
		const screen = await render(
			<CurrentDuration startTime={startTime} compact />,
		);

		await expect.element(screen.getByText("Duration")).not.toBeInTheDocument();
		expect(screen.container.textContent).toBe("0:44:30");

		act(() => {
			vi.advanceTimersByTime(1000);
		});

		expect(screen.container.textContent).toBe("0:44:31");
		await screen.unmount();
	});

	it("counts total hours past a day", async () => {
		const startTime = "2026-04-07T09:55:00.000Z";
		const screen = await render(<CurrentDuration startTime={startTime} />);

		const valueEl = screen.container.querySelector("p.text-base");
		expect(valueEl?.textContent).toBe("26:05:00");
		await screen.unmount();
	});
});
