import "@/styles/globals.css";
import { useState } from "react";
import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Button } from "./Button";
import {
	Dialog,
	DialogBody,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "./Dialog";
import { Input } from "./Input";

it("presents the same named task at the bottom on a narrow screen and centered on desktop", async () => {
	await page.viewport(390, 844);
	const screen = await render(
		<Dialog>
			<DialogTrigger asChild>
				<Button>Edit gym</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Edit gym</DialogTitle>
					<DialogDescription>Change gym settings.</DialogDescription>
				</DialogHeader>
			</DialogContent>
		</Dialog>,
	);
	await screen.getByRole("button", { name: "Edit gym" }).click();
	const dialog = screen.getByRole("dialog", { name: "Edit gym" });
	await expect
		.poll(() => Math.round(dialog.element().getBoundingClientRect().bottom))
		.toBe(844);
	await page.viewport(1280, 800);
	await expect
		.poll(() => {
			const { top, bottom } = dialog.element().getBoundingClientRect();
			return Math.round((top + bottom) / 2);
		})
		.toBe(400);
	await userEvent.keyboard("{Escape}");
	await expect
		.element(screen.getByRole("button", { name: "Edit gym" }))
		.toHaveFocus();
});

function EditName() {
	const [name, setName] = useState("Home gym");
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) setName("Home gym");
			}}
		>
			<DialogTrigger asChild>
				<Button size="sm">Edit gym</Button>
			</DialogTrigger>
			<DialogContent mobile="tall" dirty={name !== "Home gym"}>
				<DialogHeader>
					<DialogTitle>Edit gym</DialogTitle>
					<DialogDescription>Change the saved name.</DialogDescription>
				</DialogHeader>
				<label htmlFor="test-gym-name">Name</label>
				<Input
					id="test-gym-name"
					value={name}
					onChange={(e) => setName(e.target.value)}
				/>
				<DialogClose asChild>
					<Button variant="outline">Cancel</Button>
				</DialogClose>
			</DialogContent>
		</Dialog>
	);
}

it("traps focus and keeps a dirty draft on Escape and backdrop; explicit Cancel returns focus", async () => {
	await page.viewport(390, 844);
	const screen = await render(<EditName />);
	const open = screen.getByRole("button", { name: "Edit gym" });
	await open.click();
	const name = screen.getByRole("textbox", { name: "Name" });
	const close = screen.getByRole("button", { name: "Close" });
	await expect.element(name).toHaveFocus();
	await userEvent.tab({ shift: true });
	await expect.element(close).toHaveFocus();
	await userEvent.tab();
	await expect.element(name).toHaveFocus();
	await name.fill("New name");
	await userEvent.keyboard("{Escape}");
	const backdrop = document.elementFromPoint(2, 2);
	if (!(backdrop instanceof HTMLElement)) throw new Error("Backdrop not found");
	await userEvent.click(backdrop, { position: { x: 2, y: 2 } });
	await expect.element(name).toHaveValue("New name");
	await expect
		.element(screen.getByRole("button", { name: "Cancel edits", exact: true }))
		.toBeVisible();
	await screen.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect.element(open).toHaveFocus();
	await open.click();
	await expect.element(name).toHaveValue("Home gym");
	await userEvent.click(document.elementFromPoint(2, 2) as HTMLElement, {
		position: { x: 2, y: 2 },
	});
	await expect.element(open).toHaveFocus();
});

function FilteredRecord() {
	const [available, setAvailable] = useState(true);
	return (
		<Dialog>
			<Button data-overlay-focus-fallback="" variant="outline">
				Back to gyms
			</Button>
			{available && (
				<DialogTrigger asChild>
					<Button>Edit record</Button>
				</DialogTrigger>
			)}
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Edit record</DialogTitle>
					<DialogDescription>Change the saved record.</DialogDescription>
				</DialogHeader>
				<DialogClose asChild>
					<Button onClick={() => setAvailable(false)}>Save record</Button>
				</DialogClose>
			</DialogContent>
		</Dialog>
	);
}

it("returns focus to a useful fallback when the opener is removed", async () => {
	const screen = await render(<FilteredRecord />);
	await screen.getByRole("button", { name: "Edit record" }).click();
	await screen.getByRole("button", { name: "Save record" }).click();
	await expect
		.element(screen.getByRole("button", { name: "Back to gyms" }))
		.toHaveFocus();
});

it("lets clicks through a closing backdrop after its exit animation ends", async () => {
	const screen = await render(<EditName />);
	await screen.getByRole("button", { name: "Edit gym" }).click();
	await expect
		.element(screen.getByRole("textbox", { name: "Name" }))
		.toBeVisible();
	const backdrop = document.querySelector<HTMLElement>(".tempo-backdrop-exit");
	if (!backdrop) throw new Error("Backdrop not found");
	// Read in the same task as `finish()`, before Radix handles `animationend`
	// and while React still has the backdrop mounted.
	const afterExit = new Promise((resolve) => {
		const observer = new MutationObserver(() => {
			if (backdrop.dataset.state !== "closed") return;
			observer.disconnect();
			backdrop.getAnimations()[0]?.finish();
			resolve({
				pointerEvents: getComputedStyle(backdrop).pointerEvents,
				isConnected: backdrop.isConnected,
			});
		});
		observer.observe(backdrop, { attributeFilter: ["data-state"] });
	});
	await userEvent.keyboard("{Escape}");
	await expect(afterExit).resolves.toEqual({
		pointerEvents: "none",
		isConnected: true,
	});
});

const FIELDS = Array.from({ length: 12 }, (_, index) => `Field ${index + 1}`);

it("keeps the title and Close in view while a sheet reveals its lowest field and live region", async () => {
	await page.viewport(390, 664);
	const screen = await render(
		<Dialog defaultOpen>
			<DialogContent mobile="tall" scroll="body">
				<DialogHeader>
					<DialogTitle>Gym settings</DialogTitle>
					<DialogDescription>Change the saved gym.</DialogDescription>
				</DialogHeader>
				<DialogBody>
					{FIELDS.map((field) => (
						<div key={field} className="py-4">
							<label htmlFor={field}>{field}</label>
							<Input id={field} />
						</div>
					))}
					<p role="status" className="sr-only">
						Saved
					</p>
				</DialogBody>
			</DialogContent>
		</Dialog>,
	);
	const dialog = screen.getByRole("dialog", { name: "Gym settings" }).element();
	const title = screen.getByRole("heading", { name: "Gym settings" }).element();
	const close = screen.getByRole("button", { name: "Close" }).element();
	const field = screen.getByRole("textbox", { name: "Field 12" }).element();
	const status = screen.getByRole("status").element();
	await expect
		.poll(() => dialog.getBoundingClientRect().top)
		.toBeGreaterThan(0);
	const top = dialog.getBoundingClientRect().top;
	// WebKit reveals a focused field above the soft keyboard by scrolling every ancestor.
	for (const target of [field, status]) {
		if (target instanceof HTMLInputElement) target.focus();
		target.scrollIntoView({ block: "end" });
		dialog.scrollTop = dialog.scrollHeight;
		expect(dialog.scrollTop).toBe(0);
		expect(dialog.getBoundingClientRect().top).toBe(top);
		for (const pinned of [title, close]) {
			expect(pinned.getBoundingClientRect().top).toBeGreaterThanOrEqual(top);
		}
	}
	expect(field.getBoundingClientRect().bottom).toBeLessThanOrEqual(
		dialog.getBoundingClientRect().bottom,
	);
});

it("uses actual separate 44px hit areas on narrow layouts without removing the compact desktop size", async () => {
	await page.viewport(1280, 800);
	const screen = await render(
		<div className="flex gap-2">
			<Button size="sm">Edit</Button>
			<Button variant="ghost" size="icon" aria-label="Actions" />
		</div>,
	);
	const edit = screen.getByRole("button", { name: "Edit" }).element();
	const actions = screen.getByRole("button", { name: "Actions" }).element();
	expect(edit.getBoundingClientRect().height).toBe(36);
	await page.viewport(320, 640);
	for (const control of [edit, actions]) {
		const { width, height, left, top } = control.getBoundingClientRect();
		expect(width).toBeGreaterThanOrEqual(44);
		expect(height).toBeGreaterThanOrEqual(44);
		expect(document.elementFromPoint(left + 1, top + height / 2)).toBe(control);
		expect(document.elementFromPoint(left + width / 2, top + height - 1)).toBe(
			control,
		);
	}
	expect(edit.getBoundingClientRect().right).toBeLessThan(
		actions.getBoundingClientRect().left,
	);
});
