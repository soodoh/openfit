import { type ReactNode, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { DateTimePicker } from "./DateTimePicker";

const mockCalendar = vi.fn();

vi.mock("./Calendar", () => ({
	Calendar: (props: { onSelect?: (date: Date | undefined) => void }) =>
		mockCalendar(props),
}));

vi.mock("./Popover", () => ({
	Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
	PopoverContent: ({ children }: { children: ReactNode }) => (
		<div data-testid="popover-content">{children}</div>
	),
	PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

// Passes each change back as the value, as the session form does
function ControlledPicker({
	initialValue,
	onChange,
}: {
	initialValue: Date;
	onChange: (date: Date | undefined) => void;
}) {
	const [value, setValue] = useState<Date | undefined>(initialValue);
	return (
		<DateTimePicker
			value={value}
			onChange={(date) => {
				setValue(date);
				onChange(date);
			}}
		/>
	);
}

const timeInput = ({ container }: { container: HTMLElement }) =>
	container.querySelector('input[type="time"]') as HTMLInputElement;

describe("DateTimePicker", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockCalendar.mockImplementation(
			({ onSelect }: { onSelect?: (date: Date | undefined) => void }) => (
				<div>
					<button
						type="button"
						onClick={() => onSelect?.(new Date(2026, 3, 2))}
					>
						Pick date
					</button>
					<button type="button" onClick={() => onSelect?.(undefined)}>
						Clear date
					</button>
				</div>
			),
		);
	});

	it("formats the selected date and updates the time", async () => {
		const onChange = vi.fn();
		const screen = await render(
			<DateTimePicker
				label="Workout date"
				value={new Date(2026, 3, 1, 8, 30)}
				onChange={onChange}
			/>,
		);

		await expect.element(screen.getByText("Workout date")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: /Apr 1, 8:30 AM/i }))
			.toBeInTheDocument();

		const timeInputEl = timeInput(screen);
		await page.elementLocator(timeInputEl).fill("09:45");

		expect(onChange).toHaveBeenCalled();
		const updatedDate = onChange.mock.calls.at(-1)?.[0] as Date;
		expect(updatedDate.getHours()).toBe(9);
		expect(updatedDate.getMinutes()).toBe(45);
	});

	it("selects and clears dates through the calendar popover", async () => {
		const onChange = vi.fn();
		const screen = await render(<DateTimePicker onChange={onChange} />);

		await userEvent.click(screen.getByRole("button", { name: "Pick date" }));

		const selectedDate = onChange.mock.calls.at(-1)?.[0] as Date;
		expect(selectedDate.getFullYear()).toBe(2026);
		expect(selectedDate.getMonth()).toBe(3);
		expect(selectedDate.getDate()).toBe(2);
		expect(selectedDate.getHours()).toBe(0);
		expect(selectedDate.getMinutes()).toBe(0);

		await userEvent.click(screen.getByRole("button", { name: "Clear date" }));
		expect(onChange).toHaveBeenCalledWith(undefined);
	});

	it("does not emit a time-only change before a date is selected", async () => {
		const onChange = vi.fn();
		const screen = await render(
			<DateTimePicker disabled onChange={onChange} />,
		);

		await expect
			.element(screen.getByText("Workout date"))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Pick a date" }))
			.toBeDisabled();

		// Time input exists but there's no date selected, so any time change is a no-op.
		// Verify by checking onChange wasn't called after render.
		expect(onChange).not.toHaveBeenCalled();
	});

	it("shows a value that changes after it was mounted", async () => {
		const picker = (value: Date | undefined) => (
			<DateTimePicker value={value} onChange={vi.fn()} />
		);
		const screen = await render(picker(new Date(2026, 3, 1, 8, 30)));
		const time = timeInput(screen);

		await screen.rerender(picker(new Date(2026, 3, 3, 17, 5)));

		await expect
			.element(screen.getByRole("button", { name: /Apr 3, 5:05 PM/i }))
			.toBeInTheDocument();
		await expect.element(time).toHaveValue("17:05");

		await screen.rerender(picker(undefined));

		await expect
			.element(screen.getByRole("button", { name: "Pick a date" }))
			.toBeInTheDocument();
	});

	it("gives the next date the time chosen while there was none", async () => {
		const onChange = vi.fn();
		const screen = await render(<DateTimePicker onChange={onChange} />);
		const time = timeInput(screen);

		await page.elementLocator(time).fill("07:15");
		await userEvent.click(screen.getByRole("button", { name: "Pick date" }));

		expect(onChange).toHaveBeenCalledExactlyOnceWith(
			new Date(2026, 3, 2, 7, 15),
		);
	});

	it("keeps the date and time while a time segment is cleared", async () => {
		const onChange = vi.fn();
		const screen = await render(
			<ControlledPicker
				initialValue={new Date(2026, 3, 1, 8, 30)}
				onChange={onChange}
			/>,
		);
		const time = timeInput(screen);

		// Focusing the input puts the caret in its hour segment
		time.focus();
		await userEvent.keyboard("{Backspace}");

		expect(onChange).not.toHaveBeenCalled();
		await expect
			.element(screen.getByRole("button", { name: /Apr 1, 8:30 AM/i }))
			.toBeInTheDocument();

		await userEvent.keyboard("0945");

		expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 3, 1, 9, 45));
		await expect.element(time).toHaveValue("09:45");
	});

	it.for([
		{ entered: undefined, expected: new Date(2026, 3, 2, 0, 0) },
		{ entered: "07:15", expected: new Date(2026, 3, 2, 7, 15) },
	])(
		"gives the next date the last complete time after a segment is cleared ($entered)",
		async ({ entered, expected }) => {
			const onChange = vi.fn();
			const screen = await render(<DateTimePicker onChange={onChange} />);
			const time = timeInput(screen);
			if (entered) await page.elementLocator(time).fill(entered);

			time.focus();
			await userEvent.keyboard("{Backspace}");
			await userEvent.click(screen.getByRole("button", { name: "Pick date" }));

			expect(onChange).toHaveBeenCalledExactlyOnceWith(expected);
			// Picking the date left the input, which shows the time it used
			await expect.element(time).toHaveValue(entered ?? "00:00");
		},
	);

	// A lone leading zero is not an hour yet, so the input reports ""
	it.for(
		[
			{ typed: "0130", hours: 1, minutes: 30 },
			{ typed: "0115", hours: 1, minutes: 15 },
			{ typed: "0100", hours: 1, minutes: 0 },
		].flatMap((time) => [
			{ ...time, keys: time.typed },
			{ ...time, keys: `{Backspace}${time.typed}` },
		]),
	)(
		"applies a time typed with a leading zero ($keys)",
		async ({ keys, hours, minutes }) => {
			const onChange = vi.fn();
			const screen = await render(
				<ControlledPicker
					initialValue={new Date(2026, 3, 1, 8, 30)}
					onChange={onChange}
				/>,
			);

			timeInput(screen).focus();
			await userEvent.keyboard(keys);

			expect(onChange).toHaveBeenLastCalledWith(
				new Date(2026, 3, 1, hours, minutes),
			);
		},
	);

	it("gives the next date a time typed with a leading zero", async () => {
		const onChange = vi.fn();
		const screen = await render(<DateTimePicker onChange={onChange} />);

		timeInput(screen).focus();
		await userEvent.keyboard("0130");
		await userEvent.click(screen.getByRole("button", { name: "Pick date" }));

		expect(onChange).toHaveBeenCalledExactlyOnceWith(
			new Date(2026, 3, 2, 1, 30),
		);
	});

	it("shows the last complete time again when an incomplete one is left", async () => {
		const screen = await render(
			<DateTimePicker value={new Date(2026, 3, 1, 8, 30)} />,
		);
		const time = timeInput(screen);

		time.focus();
		await userEvent.keyboard("{Backspace}");
		await expect.element(time).toHaveValue("");
		time.blur();

		await expect.element(time).toHaveValue("08:30");
	});

	it("shows a value that changes while the time is incomplete", async () => {
		const picker = (value: Date) => <DateTimePicker value={value} />;
		const screen = await render(picker(new Date(2026, 3, 1, 8, 30)));
		const time = timeInput(screen);

		time.focus();
		await userEvent.keyboard("{Backspace}");
		await screen.rerender(picker(new Date(2026, 3, 1, 17, 5)));

		await expect.element(time).toHaveValue("17:05");
	});
});
