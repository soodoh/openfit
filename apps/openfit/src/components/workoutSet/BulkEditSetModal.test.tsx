import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import type { Units } from "@/lib/types";
import { createWorkoutSession, createWorkoutSetGroup } from "@/test/fixtures";
import { BulkEditSetModal } from "./BulkEditSetModal";

const units: Units = {
	repetitionUnits: [
		{ id: "reps", name: "Reps" },
		{ id: "seconds", name: "Seconds" },
	],
	weightUnits: [
		{ id: "lb", name: "lb" },
		{ id: "kg", name: "kg" },
	],
};

const setGroup = createWorkoutSetGroup({
	id: "group-1",
	sets: [{ exercise: { name: "Bench" } }],
});

async function openBulkEdit(
	fetch: typeof globalThis.fetch,
	group = setGroup,
	offered = units,
) {
	vi.stubGlobal("fetch", fetch);
	const onClose = vi.fn();
	const queryClient = new QueryClient();
	const screen = await render(
		<QueryClientProvider client={queryClient}>
			<BulkEditSetModal
				open
				onClose={onClose}
				setGroup={group}
				units={offered}
				groupTitle="Bench"
			/>
		</QueryClientProvider>,
	);
	return {
		dialog: screen.getByRole("dialog", { name: "Bulk Update Sets" }),
		onClose,
	};
}

describe("BulkEditSetModal", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("updates only the entered field, accepting deliberate zero", async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValue(Response.json(createWorkoutSession()));
		const { dialog, onClose } = await openBulkEdit(fetch);
		await expect
			.element(
				dialog.getByText(
					"Bench · 1 set, including logged sets. Blank fields and unchanged units are kept as-is.",
				),
			)
			.toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Update" }))
			.toHaveAttribute("aria-disabled", "true");
		await dialog.getByRole("textbox", { name: "Weight" }).fill("0");
		await dialog.getByRole("button", { name: "Update" }).click();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(fetch.mock.calls[0]?.[0]).toBe("/api/set-groups/group-1/bulk-edit");
		expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
			weight: 0,
		});
	});

	it("updates a timed target and rest while leaving the weight and unit unchanged", async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValue(Response.json(createWorkoutSession()));
		const { dialog, onClose } = await openBulkEdit(fetch);
		const duration = dialog.getByRole("textbox", { name: "Reps / time" });
		await dialog
			.getByRole("combobox", { name: "Reps unit" })
			.selectOptions("seconds");
		await dialog
			.getByRole("combobox", { name: "Weight unit" })
			.selectOptions("kg");
		await dialog
			.getByRole("combobox", { name: "Weight unit" })
			.selectOptions("");
		await dialog
			.getByRole("textbox", { name: "Rest time (MM:ss)" })
			.fill("0:35");
		const update = dialog.getByRole("button", { name: "Update" });
		await duration.fill("12.5");
		await update.click();
		await expect
			.element(dialog.getByRole("status"))
			.toHaveTextContent(
				"Enter valid values, or leave fields blank to keep them unchanged.",
			);
		expect(fetch).not.toHaveBeenCalled();
		await duration.fill("12");
		await update.click();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toEqual({
			reps: 12,
			repetitionUnitId: "seconds",
			restTime: 35,
		});
	});

	it("keeps invalid or failed edits editable and retries the same draft", async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(
				Response.json({ error: "Try later" }, { status: 503 }),
			)
			.mockResolvedValueOnce(Response.json(createWorkoutSession()));
		const { dialog, onClose } = await openBulkEdit(fetch);
		const weight = dialog.getByRole("textbox", { name: "Weight" });
		const update = dialog.getByRole("button", { name: "Update" });
		await weight.fill("-10");
		await update.click();
		await expect
			.element(dialog.getByRole("status"))
			.toHaveTextContent(
				"Enter valid values, or leave fields blank to keep them unchanged.",
			);
		expect(fetch).not.toHaveBeenCalled();
		await weight.fill("62.5");
		await dialog
			.getByRole("combobox", { name: "Weight unit" })
			.selectOptions("kg");
		await update.click();
		await expect
			.element(dialog.getByRole("status"))
			.toHaveTextContent("Couldn’t update these sets. Try again.");
		await expect.element(weight).toHaveValue("62.5");
		await update.click();
		await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(JSON.parse(String(fetch.mock.lastCall?.[1]?.body))).toEqual({
			weight: 62.5,
			weightUnitId: "kg",
		});
	});

	const assisted = { id: "dip", loadType: "assisted" } as const;
	const bodyweight = { id: "pull-up", loadType: "bodyweight" } as const;
	const external = { id: "bench", loadType: "external" } as const;

	it.each([
		{ sets: "assisted", exercises: [assisted, assisted], label: "Assistance" },
		{
			sets: "bodyweight",
			exercises: [bodyweight, bodyweight],
			label: "Added weight",
		},
		{ sets: "external", exercises: [external], label: "Weight" },
		{
			sets: "assisted and bodyweight",
			exercises: [assisted, bodyweight],
			label: "Weight",
		},
		{ sets: "hidden", exercises: [null], label: "Weight" },
		{
			sets: "hidden and assisted",
			exercises: [null, assisted],
			label: "Weight",
		},
	])("labels the weight of $sets sets $label", async ({ exercises, label }) => {
		const { dialog } = await openBulkEdit(
			vi.fn<typeof globalThis.fetch>(),
			createWorkoutSetGroup({
				sets: exercises.map((exercise) => ({ exercise })),
			}),
		);

		await expect
			.element(dialog.getByRole("textbox", { name: label, exact: true }))
			.toBeVisible();
		await expect
			.element(dialog.getByText(label, { exact: true }))
			.toBeVisible();
	});

	it("doesn't offer units the catalog has retired", async () => {
		const { dialog } = await openBulkEdit(vi.fn(), setGroup, {
			repetitionUnits: [
				...units.repetitionUnits,
				{ id: "laps", name: "Laps", retired: true },
			],
			weightUnits: [
				...units.weightUnits,
				{ id: "stone", name: "st", retired: true },
			],
		});

		for (const [field, choices] of [
			["Reps unit", ["Keep current", "Reps", "Seconds"]],
			["Weight unit", ["Keep current", "lb", "kg"]],
		] as const) {
			const select = dialog.getByRole("combobox", { name: field }).element();
			expect(
				Array.from((select as HTMLSelectElement).options, (o) => o.text),
			).toEqual(choices);
		}
	});
});
