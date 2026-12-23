import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/Dialog";
import { toast } from "@/lib/toast";
import { Toaster } from "./Toaster";
import "@/styles/globals.css";

async function openDialogWithToast(onClick = vi.fn()) {
	const onOpenChange = vi.fn();
	const screen = await render(
		<>
			<Toaster />
			<Dialog open onOpenChange={onOpenChange}>
				<DialogContent mobile="tall">
					<DialogTitle>Routine builder</DialogTitle>
					<DialogDescription>Plan the week.</DialogDescription>
					<button type="button">Monday</button>
				</DialogContent>
			</Dialog>
		</>,
	);
	const dialog = screen.getByRole("dialog", { name: "Routine builder" });
	const monday = dialog.getByRole("button", { name: "Monday" });
	await monday.click();
	toast.error({
		title: "Couldn't update the schedule",
		action: { label: "Retry", onClick },
		duration: 0,
	});
	const notices = screen.getByRole("region", { name: "Notifications" });
	return {
		screen,
		dialog,
		monday,
		notices,
		onClick,
		onOpenChange,
		retry: notices.getByRole("button", { name: "Retry" }),
		dismiss: notices.getByRole("button", { name: "Dismiss notification" }),
		close: dialog.getByRole("button", { name: "Close" }),
	};
}

/** Whether the element is what a press at its centre would hit. */
function isOnTop(element: Element) {
	const { x, y, width, height } = element.getBoundingClientRect();
	return element.contains(
		document.elementFromPoint(x + width / 2, y + height / 2),
	);
}

describe("Toaster over an open dialog", () => {
	beforeEach(() => {
		toast.clear();
	});

	afterEach(async () => {
		toast.clear();
		await page.viewport(414, 896);
	});

	it.each([390, 1280])("shows the notice above it at %ipx", async (width) => {
		await page.viewport(width, 844);
		const { notices, retry, dismiss } = await openDialogWithToast();
		const title = notices.getByText("Couldn't update the schedule");

		await expect.poll(() => isOnTop(title.element())).toBe(true);
		expect(isOnTop(retry.element())).toBe(true);
		expect(isOnTop(dismiss.element())).toBe(true);
	});

	it("runs the action and dismisses without closing the dialog", async () => {
		const { retry, monday, onClick, onOpenChange, dialog } =
			await openDialogWithToast();

		await retry.click();

		expect(onClick).toHaveBeenCalledTimes(1);
		await expect.element(retry).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
		await expect.element(dialog).toBeVisible();
		await expect.element(monday).toHaveFocus();
	});

	it("dismisses without closing the dialog", async () => {
		const { dismiss, monday, onOpenChange } = await openDialogWithToast();

		await dismiss.click();

		await expect.element(dismiss).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
		await expect.element(monday).toHaveFocus();
	});

	it("leaves focus in place when the notice is pressed", async () => {
		const { notices, monday } = await openDialogWithToast();

		await notices.getByText("Couldn't update the schedule").click();

		await expect.element(monday).toHaveFocus();
	});

	it("takes Safari's Option+Tab to the notices", async () => {
		const { retry, close } = await openDialogWithToast();
		await userEvent.tab();
		await expect.element(close).toHaveFocus();

		await userEvent.keyboard("{Alt>}{Tab}{/Alt}");

		await expect.element(retry).toHaveFocus();
	});

	it("serves the topmost of two stacked dialogs", async () => {
		const onOuterChange = vi.fn();
		const onInnerChange = vi.fn();
		const screen = await render(
			<>
				<Toaster />
				<Dialog open onOpenChange={onOuterChange}>
					<DialogContent>
						<DialogTitle>Routine builder</DialogTitle>
						<DialogDescription>Plan the week.</DialogDescription>
						<Dialog onOpenChange={onInnerChange}>
							<DialogTrigger>Edit day</DialogTrigger>
							<DialogContent>
								<DialogTitle>Day</DialogTitle>
								<DialogDescription>Name the day.</DialogDescription>
							</DialogContent>
						</Dialog>
					</DialogContent>
				</Dialog>
			</>,
		);
		await screen.getByRole("button", { name: "Edit day" }).click();
		const close = screen
			.getByRole("dialog", { name: "Day" })
			.getByRole("button", { name: "Close" });
		await expect.element(close).toHaveFocus();
		toast.error({ title: "Couldn't save the day", duration: 0 });
		const dismiss = screen.getByRole("button", {
			name: "Dismiss notification",
		});
		await expect.element(dismiss).toBeInTheDocument();

		await userEvent.tab();
		await expect.element(dismiss).toHaveFocus();
		await userEvent.tab();
		await expect.element(close).toHaveFocus();
		await dismiss.click();

		await expect.element(dismiss).not.toBeInTheDocument();
		await expect.element(close).toHaveFocus();
		expect(onInnerChange).toHaveBeenCalledTimes(1);
		expect(onOuterChange).not.toHaveBeenCalled();
	});

	it("keeps the notice available to assistive technology", async () => {
		const { screen } = await openDialogWithToast();

		await expect
			.element(screen.getByRole("status"))
			.toHaveTextContent("Couldn't update the schedule");
		await expect
			.element(screen.getByRole("region", { name: "Notifications" }))
			.toBeInTheDocument();
	});

	it("puts the notice in the dialog's Tab order, both ways", async () => {
		const { monday, retry, dismiss, close } = await openDialogWithToast();

		await userEvent.tab();
		await expect.element(close).toHaveFocus();
		await userEvent.tab();
		await expect.element(retry).toHaveFocus();
		await userEvent.tab();
		await expect.element(dismiss).toHaveFocus();
		await userEvent.tab();
		await expect.element(monday).toHaveFocus();

		await userEvent.tab({ shift: true });
		await expect.element(dismiss).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect.element(retry).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect.element(close).toHaveFocus();
	});

	it("returns focus into the dialog when the focused notice is dismissed", async () => {
		const { close, dismiss, onOpenChange } = await openDialogWithToast();
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		await expect.element(dismiss).toHaveFocus();

		await userEvent.keyboard("{Enter}");

		await expect.element(dismiss).not.toBeInTheDocument();
		await expect.element(close).toHaveFocus();
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});
