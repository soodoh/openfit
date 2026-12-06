import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { useWorkoutRest } from "@/hooks/use-workout-rest";
import { clearRestTimerState } from "@/lib/rest-timer-storage";
import { RestTimer } from "./RestTimer";

const sessionId = "rest-test";
function Workout() {
	const rest = useWorkoutRest(sessionId);
	return (
		<>
			<button type="button" onClick={() => rest.start(2)}>
				Log set
			</button>
			<RestTimer rest={rest} />
			<Dialog>
				<DialogTrigger>Finish</DialogTrigger>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Finish review</DialogTitle>
						<DialogDescription>Review the workout.</DialogDescription>
					</DialogHeader>
				</DialogContent>
			</Dialog>
		</>
	);
}

describe("RestTimer", () => {
	beforeEach(() => clearRestTimerState(sessionId));
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("labels idle rest as Ready", async () => {
		const screen = await render(<Workout />);
		await expect
			.element(screen.getByRole("button", { name: "Rest: Ready" }))
			.toBeVisible();
	});

	it("starts in place, announces expiry once, and keeps the completed display", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(<Workout />);
		await userEvent.click(screen.getByRole("button", { name: "Log set" }));
		await expect
			.element(screen.getByRole("button", { name: "Rest: Running" }))
			.toBeVisible();
		await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
		await vi.advanceTimersByTimeAsync(2000);
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Rest done");
		await userEvent.click(screen.getByRole("button", { name: "Rest done" }));
		const panel = screen.getByRole("dialog", { name: "Rest timer" });
		await expect
			.element(panel.getByText("Rest done", { exact: true }))
			.toBeVisible();
		await expect.element(panel.getByRole("status")).toBeEmptyDOMElement();
	});

	it("announces expiry once even while the Finish review is open", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(<Workout />);
		await screen.getByRole("button", { name: "Log set" }).click();
		await screen.getByRole("button", { name: "Finish", exact: true }).click();
		await expect
			.element(screen.getByRole("dialog", { name: "Finish review" }))
			.toBeVisible();
		await vi.advanceTimersByTimeAsync(2000);
		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Rest done");
		await expect
			.element(screen.getByRole("dialog", { name: "Finish review" }))
			.toBeVisible();
	});

	it("restores a paused countdown and mute preference without replaying expiry", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(<Workout />);
		await screen.getByRole("button", { name: "Log set" }).click();
		await screen.getByRole("button", { name: "Rest: Running" }).click();
		await screen.getByRole("button", { name: "Pause rest" }).click();
		await screen
			.getByRole("button", { name: "Mute rest timer alerts" })
			.click();
		await screen.unmount();
		await vi.advanceTimersByTimeAsync(10_000);
		const resumed = await render(<Workout />);
		const paused = resumed.getByRole("button", { name: "Rest: Paused" });
		await expect
			.element(paused.getByText("0:02", { exact: true }))
			.toBeVisible();
		await paused.click();
		await expect
			.element(resumed.getByRole("button", { name: "Mute rest timer alerts" }))
			.toHaveAttribute("aria-pressed", "true");
		await resumed.getByRole("button", { name: "Resume rest" }).click();
		await vi.advanceTimersByTimeAsync(2000);
		const panel = resumed.getByRole("dialog", { name: "Rest timer" });
		await expect
			.element(panel.getByRole("status"))
			.toHaveTextContent("Rest done");
		await resumed.unmount();
		const done = await render(<Workout />);
		await expect
			.element(done.getByRole("button", { name: "Rest done" }))
			.toBeVisible();
		await expect.element(done.getByRole("status")).toBeEmptyDOMElement();
	});

	it("restores a running countdown and shows expiry if it finished away from the workout", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(<Workout />);
		await screen.getByRole("button", { name: "Log set" }).click();
		await screen.unmount();
		await vi.advanceTimersByTimeAsync(1000);
		const resumed = await render(<Workout />);
		await expect
			.element(
				resumed
					.getByRole("button", { name: "Rest: Running" })
					.getByText("0:01"),
			)
			.toBeVisible();
		await resumed.unmount();
		await vi.advanceTimersByTimeAsync(1000);
		const finished = await render(<Workout />);
		await expect
			.element(finished.getByRole("button", { name: "Rest done" }))
			.toBeVisible();
		await expect.element(finished.getByRole("status")).toBeEmptyDOMElement();
	});

	it("adjusts the ready and running durations, then resets without ending rest", async () => {
		vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
		const screen = await render(<Workout />);
		await screen.getByRole("button", { name: "Rest: Ready" }).click();
		const panel = screen.getByRole("dialog", { name: "Rest timer" });
		const decrease = panel.getByRole("button", {
			name: "Decrease rest timer by 10 seconds",
		});
		await decrease.click();
		await expect
			.element(panel.getByText("1:20", { exact: true }))
			.toBeVisible();
		await panel.getByRole("button", { name: "Start rest" }).click();
		await decrease.click();
		await expect
			.element(panel.getByText("1:10", { exact: true }))
			.toBeVisible();
		await panel.getByRole("button", { name: "Reset" }).click();
		await expect
			.element(panel.getByText("Ready", { exact: true }))
			.toBeVisible();
		await expect.element(panel.getByRole("status")).toBeEmptyDOMElement();
		await panel.getByRole("button", { name: "Close", exact: true }).click();
		await screen.getByRole("button", { name: "Log set" }).click();
		await screen.getByRole("button", { name: "Rest: Running" }).click();
		await decrease.click();
		await expect
			.element(panel.getByText("0:00", { exact: true }))
			.toBeVisible();
		await expect
			.element(panel.getByRole("status"))
			.toHaveTextContent("Rest done");
	});

	it("offers notification permission only until the browser decides", async () => {
		const requestPermission = vi.fn().mockResolvedValue("denied");
		vi.stubGlobal("Notification", { permission: "default", requestPermission });
		const screen = await render(<Workout />);
		await screen.getByRole("button", { name: "Rest: Ready" }).click();
		const enable = screen.getByRole("button", { name: "Enable notifications" });
		await enable.click();
		await expect.element(enable).not.toBeInTheDocument();
		expect(requestPermission).toHaveBeenCalledOnce();
	});

	it("pauses, adjusts, and distinguishes skip from expiry", async () => {
		const screen = await render(<Workout />);
		await userEvent.click(screen.getByRole("button", { name: "Rest: Ready" }));
		await userEvent.click(screen.getByRole("button", { name: "Start rest" }));
		await userEvent.click(screen.getByRole("button", { name: "Pause rest" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Increase rest timer by 10 seconds" }),
		);
		await expect
			.element(screen.getByText("1:40", { exact: true }).last())
			.toBeVisible();
		await userEvent.click(screen.getByRole("button", { name: "Resume rest" }));
		await userEvent.click(screen.getByRole("button", { name: "Skip rest" }));
		await expect
			.element(screen.getByRole("button", { name: "Rest: Skipped" }))
			.toHaveFocus();
		await expect.element(screen.getByRole("status")).toBeEmptyDOMElement();
	});
});
