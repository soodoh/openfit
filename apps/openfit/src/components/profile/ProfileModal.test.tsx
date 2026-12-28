import {
	focusManager,
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useGyms } from "@/hooks/queries/use-gyms";
import { useUnits } from "@/hooks/queries/use-lookups";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { queryKeys } from "@/lib/query-keys";
import type { Gym, Units } from "@/lib/types";
import {
	createJsonSuccessResponse,
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createUserProfile } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { ProfileModal } from "./ProfileModal";

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	setTheme: vi.fn(),
	updateProfile: vi.fn(),
	createGym: vi.fn(),
	updateGym: vi.fn(),
	deleteGym: vi.fn(),
	setDefaultGym: vi.fn(),
	useUserProfile: vi.fn<Hooks["useUserProfile"]>(),
	useGyms: vi.fn<Hooks["useGyms"]>(),
	useUnits: vi.fn<Hooks["useUnits"]>(),
}));

vi.mock("next-themes", () => ({
	useTheme: () => ({ setTheme: hooks.setTheme }),
}));

vi.mock("@/hooks", () => ({
	useUserProfile: hooks.useUserProfile,
	useGyms: hooks.useGyms,
	useUnits: hooks.useUnits,
	useEquipment: () =>
		queryResult.loaded([
			{ id: "rack", name: "Squat rack" },
			{ id: "bench", name: "Bench" },
		]),
	useUpdateUserProfile: () => ({ mutateAsync: hooks.updateProfile }),
	useCreateGym: () => ({ mutateAsync: hooks.createGym }),
	useUpdateGym: () => ({ mutateAsync: hooks.updateGym }),
	useDeleteGym: () => ({ mutateAsync: hooks.deleteGym }),
	useSetDefaultGym: () => ({ mutateAsync: hooks.setDefaultGym }),
}));

const profile = createUserProfile({
	defaultGymId: "home",
	defaultWeightUnitId: "lb",
	defaultRepetitionUnitId: "reps",
});

const units: Units = {
	repetitionUnits: [
		{ id: "reps", name: "Repetitions" },
		{ id: "seconds", name: "Seconds" },
	],
	weightUnits: [
		{ id: "lb", name: "lb" },
		{ id: "kg", name: "kg" },
	],
};

const gym = (id: string, name: string, equipmentIds: string[]): Gym => ({
	id,
	userId: "user-1",
	name,
	equipmentIds,
	createdAt: new Date("2026-04-01T00:00:00.000Z"),
	updatedAt: new Date("2026-04-01T00:00:00.000Z"),
});

let gyms: Gym[];

function Harness({ onClose = vi.fn() }: { onClose?: () => void }) {
	const [open, setOpen] = useState(false);
	const account = useRef<HTMLButtonElement>(null);
	return (
		<>
			<button ref={account} type="button" onClick={() => setOpen(true)}>
				Account
			</button>
			<ProfileModal
				open={open}
				returnFocusRef={account}
				onClose={() => {
					onClose();
					setOpen(false);
				}}
			/>
		</>
	);
}

async function openProfile(
	onClose?: () => void,
	client: QueryClient = new QueryClient(),
) {
	const screen = await render(
		<QueryClientProvider client={client}>
			<Harness onClose={onClose} />
		</QueryClientProvider>,
	);
	await userEvent.click(screen.getByRole("button", { name: "Account" }));
	const dialog = page.getByRole("dialog", { name: "Profile", exact: true });
	await expect.element(dialog).toBeVisible();
	return { screen, dialog };
}

describe("ProfileModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		gyms = [
			gym("home", "Home Gym", ["rack", "bench"]),
			gym("garage", "Garage", ["bench"]),
		];
		hooks.useUserProfile.mockImplementation(() => queryResult.loaded(profile));
		hooks.useGyms.mockImplementation(() => queryResult.loaded(gyms));
		hooks.useUnits.mockReturnValue(queryResult.loaded(units));
		hooks.updateProfile.mockResolvedValue({});
		hooks.createGym.mockResolvedValue({});
		hooks.updateGym.mockResolvedValue({});
		hooks.deleteGym.mockResolvedValue({ success: true });
		hooks.setDefaultGym.mockResolvedValue({});
	});

	it("opens on Settings with every section reachable", async () => {
		const { dialog } = await openProfile();
		const sections = dialog.getByRole("tablist", { name: "Profile sections" });
		await expect
			.element(sections.getByRole("tab", { name: "Settings" }))
			.toHaveAttribute("aria-selected", "true");
		await expect
			.element(dialog.getByRole("group", { name: "Workout defaults" }))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("radiogroup", { name: "Appearance" }))
			.toBeVisible();

		await userEvent.click(sections.getByRole("tab", { name: "Equipment" }));
		await expect
			.element(dialog.getByRole("heading", { name: "Gyms" }))
			.toBeVisible();
		await userEvent.click(sections.getByRole("tab", { name: "Data" }));
		await expect
			.element(dialog.getByRole("heading", { name: "Export data" }))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("heading", { name: "Import data" }))
			.toBeVisible();
	});

	it("keeps and marks a Settings draft across sections and applies appearance only on save", async () => {
		const onClose = vi.fn();
		const { screen, dialog } = await openProfile(onClose);
		await userEvent.click(
			dialog.getByRole("combobox", { name: "Default weight unit" }),
		);
		await userEvent.click(page.getByRole("option", { name: "kg" }));
		await userEvent.click(dialog.getByRole("radio", { name: "Dark" }));
		expect(hooks.setTheme).not.toHaveBeenCalled();

		const sections = dialog.getByRole("tablist", { name: "Profile sections" });
		await expect
			.element(
				sections.getByRole("tab", { name: /^Settings, unsaved changes$/ }),
			)
			.toBeVisible();
		await userEvent.click(sections.getByRole("tab", { name: "Data" }));
		await expect
			.element(dialog.getByText("Settings has unsaved changes."))
			.toBeVisible();
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).toBeVisible();
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.click(
			dialog.getByRole("button", { name: "Review settings" }),
		);
		await expect
			.element(dialog.getByRole("combobox", { name: "Default weight unit" }))
			.toHaveTextContent("kg");
		await expect
			.element(dialog.getByRole("radio", { name: "Dark" }))
			.toBeChecked();
		await userEvent.click(
			dialog.getByRole("button", { name: "Save settings" }),
		);
		expect(hooks.updateProfile).toHaveBeenCalledWith({
			defaultRepetitionUnitId: "reps",
			defaultWeightUnitId: "kg",
			theme: "dark",
		});
		expect(hooks.setTheme).toHaveBeenCalledWith("dark");
		await expect.element(dialog).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Account" }))
			.toHaveFocus();
	});

	it("keeps the draft inline after a failed save and discards it only on Cancel", async () => {
		hooks.updateProfile.mockRejectedValueOnce(new Error("offline"));
		const onClose = vi.fn();
		const { dialog } = await openProfile(onClose);
		await userEvent.click(dialog.getByRole("radio", { name: "Light" }));
		await userEvent.click(
			dialog.getByRole("button", { name: "Save settings" }),
		);
		await expect
			.element(dialog.getByText(/Couldn't save your settings/))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("radio", { name: "Light" }))
			.toBeChecked();
		expect(hooks.setTheme).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();

		await userEvent.click(dialog.getByRole("button", { name: "Cancel edits" }));
		expect(onClose).toHaveBeenCalledTimes(1);
		await userEvent.click(page.getByRole("button", { name: "Account" }));
		await expect
			.element(page.getByRole("radio", { name: "System" }))
			.toBeChecked();
	});

	it("keeps the Settings draft and section when the profile refreshes", async () => {
		const { screen, dialog } = await openProfile();
		await userEvent.click(dialog.getByRole("radio", { name: "Dark" }));
		await userEvent.click(dialog.getByRole("tab", { name: /^Equipment$/ }));
		hooks.useUserProfile.mockImplementation(() =>
			queryResult.loaded({ ...profile, defaultGymId: "garage" }),
		);
		await screen.rerender(
			<QueryClientProvider client={new QueryClient()}>
				<Harness />
			</QueryClientProvider>,
		);
		await expect
			.element(dialog.getByRole("tab", { name: /^Equipment$/ }))
			.toHaveAttribute("aria-selected", "true");
		await userEvent.click(dialog.getByRole("tab", { name: /^Settings/ }));
		await expect
			.element(dialog.getByRole("radio", { name: "Dark" }))
			.toBeChecked();
	});

	it("offers a retired default unit only to the profile that has it", async () => {
		hooks.useUnits.mockReturnValue(
			queryResult.loaded({
				repetitionUnits: [
					{ id: "reps", name: "Repetitions", retired: true },
					{ id: "seconds", name: "Seconds" },
					{ id: "laps", name: "Laps", retired: true },
				],
				weightUnits: units.weightUnits,
			}),
		);
		const { dialog } = await openProfile();

		await userEvent.click(
			dialog.getByRole("combobox", { name: "Default repetition unit" }),
		);

		await expect
			.element(page.getByRole("option", { name: "Repetitions" }))
			.toBeVisible();
		await expect
			.element(page.getByRole("option", { name: "Seconds" }))
			.toBeVisible();
		await expect
			.element(page.getByRole("option", { name: "Laps" }))
			.not.toBeInTheDocument();
	});

	describe("body weight", () => {
		const invalid = "Enter a body weight above 0, or leave it blank.";

		async function openBodyWeight(saved: Partial<typeof profile> = {}) {
			hooks.useUserProfile.mockImplementation(() =>
				queryResult.loaded({ ...profile, ...saved }),
			);
			const { dialog } = await openProfile();
			return {
				dialog,
				input: dialog.getByRole("textbox", { name: "Body weight" }),
				unit: dialog.getByRole("combobox", { name: "Body weight unit" }),
				save: dialog.getByRole("button", { name: "Save settings" }),
			};
		}

		async function choose(combobox: Locator, option: string) {
			await userEvent.click(combobox);
			await userEvent.click(
				page.getByRole("option", { name: option, exact: true }),
			);
		}

		const saved = (changes: Record<string, unknown>) => ({
			defaultRepetitionUnitId: "reps",
			defaultWeightUnitId: "lb",
			theme: "system",
			...changes,
		});

		it.each([
			{ defaultUnit: "kg", defaultWeightUnitId: "kg", preselected: "kg" },
			{ defaultUnit: "lb", defaultWeightUnitId: "lb", preselected: "lb" },
			{
				defaultUnit: "Body Weight",
				defaultWeightUnitId: "body",
				preselected: "lb",
			},
			{ defaultUnit: "missing", defaultWeightUnitId: null, preselected: "lb" },
		])(
			"preselects $preselected for a $defaultUnit default",
			async ({ defaultWeightUnitId, preselected }) => {
				hooks.useUnits.mockReturnValue(
					queryResult.loaded({
						...units,
						weightUnits: [
							{ id: "kg", name: "kg" },
							{ id: "lb", name: "lb" },
							{ id: "body", name: "Body Weight" },
						],
					}),
				);
				const { input, unit, save } = await openBodyWeight({
					defaultWeightUnitId,
				});

				await expect.element(input).toHaveValue("");
				await expect.element(unit).toHaveTextContent(preselected);
				await expect.element(save).toBeDisabled();
			},
		);

		it("shows the saved weight in its own unit, whatever the default", async () => {
			const { dialog, input, unit, save } = await openBodyWeight({
				bodyWeight: 80.5,
				bodyWeightUnit: "kg",
			});

			await expect.element(input).toHaveValue("80.5");
			await expect.element(unit).toHaveTextContent("kg");
			await expect.element(save).toBeDisabled();

			await choose(
				dialog.getByRole("combobox", { name: "Default weight unit" }),
				"kg",
			);
			await choose(
				dialog.getByRole("combobox", { name: "Default weight unit" }),
				"lb",
			);
			await expect.element(unit).toHaveTextContent("kg");
		});

		it.each([
			{ entry: "80", bodyWeight: 80 },
			{ entry: "80.5", bodyWeight: 80.5 },
			{ entry: "80,5", bodyWeight: 80.5 },
		])(
			"saves $entry with the preselected unit",
			async ({ entry, bodyWeight }) => {
				const { input, save } = await openBodyWeight();

				await input.fill(entry);
				await userEvent.click(save);

				expect(hooks.updateProfile).toHaveBeenCalledWith(
					saved({ bodyWeight, bodyWeightUnit: "lb" }),
				);
			},
		);

		it("preselects from a new default unit until a weight is typed", async () => {
			const { dialog, input, unit, save } = await openBodyWeight();
			const defaultUnit = dialog.getByRole("combobox", {
				name: "Default weight unit",
			});

			await choose(defaultUnit, "kg");
			await expect.element(unit).toHaveTextContent("kg");
			await input.fill("80");
			await choose(defaultUnit, "lb");
			await expect.element(unit).toHaveTextContent("kg");
			await userEvent.click(save);

			expect(hooks.updateProfile).toHaveBeenCalledWith(
				saved({ bodyWeight: 80, bodyWeightUnit: "kg" }),
			);
		});

		it("follows the default unit again once a typed weight is emptied", async () => {
			const { dialog, input, unit } = await openBodyWeight();

			await input.fill("8");
			await input.clear();
			await choose(
				dialog.getByRole("combobox", { name: "Default weight unit" }),
				"kg",
			);

			await expect.element(unit).toHaveTextContent("kg");
		});

		it("saves a change of only the unit", async () => {
			const { unit, save } = await openBodyWeight({
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			});

			await choose(unit, "lb");
			await userEvent.click(save);

			expect(hooks.updateProfile).toHaveBeenCalledWith(
				saved({ bodyWeight: 80, bodyWeightUnit: "lb" }),
			);
		});

		it("clears the weight and its unit together", async () => {
			const { input, save } = await openBodyWeight({
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			});

			await input.clear();
			await userEvent.click(save);

			expect(hooks.updateProfile).toHaveBeenCalledWith(
				saved({ bodyWeight: null, bodyWeightUnit: null }),
			);
		});

		it("leaves an unchanged weight out of the save", async () => {
			const { dialog, save } = await openBodyWeight({
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			});

			await userEvent.click(dialog.getByRole("radio", { name: "Dark" }));
			await userEvent.click(save);

			expect(hooks.updateProfile).toHaveBeenCalledWith(
				saved({ theme: "dark" }),
			);
		});

		it.each(["0", "-80", "eighty"])(
			"shows an inline error for %s and saves nothing",
			async (entry) => {
				const { dialog, input, save } = await openBodyWeight();

				await input.fill(entry);
				await userEvent.click(save);

				await expect.element(dialog.getByText(invalid)).toBeVisible();
				await expect.element(input).toHaveAttribute("aria-invalid", "true");
				await expect.element(input).toHaveAccessibleDescription(/above 0/);
				await expect.element(input).toHaveFocus();
				await expect.element(input).toHaveValue(entry);
				expect(hooks.updateProfile).not.toHaveBeenCalled();

				await input.fill("80");
				await expect.element(dialog.getByText(invalid)).not.toBeInTheDocument();
				await expect.element(input).not.toHaveAttribute("aria-invalid");
			},
		);

		it("marks an unsaved weight and keeps it across sections", async () => {
			const { dialog, input } = await openBodyWeight();

			await input.fill("80");
			await userEvent.click(dialog.getByRole("tab", { name: "Data" }));
			await expect
				.element(dialog.getByRole("tab", { name: "Settings, unsaved changes" }))
				.toBeVisible();
			await userEvent.click(
				dialog.getByRole("button", { name: "Review settings" }),
			);

			await expect.element(input).toHaveValue("80");
		});
	});

	describe("gyms", () => {
		async function openEquipment() {
			const opened = await openProfile();
			await userEvent.click(
				opened.dialog.getByRole("tab", { name: /^Equipment$/ }),
			);
			return opened;
		}

		it("names each gym, its equipment and the default", async () => {
			const { dialog } = await openEquipment();
			const list = dialog.getByRole("list", { name: "Gyms" });
			const home = list.getByRole("listitem").first();
			await expect.element(home.getByText("Home Gym")).toBeVisible();
			await expect.element(home.getByText("Default")).toBeVisible();
			await expect.element(home.getByText("2 equipment items")).toBeVisible();
			const garage = list.getByRole("listitem").nth(1);
			await expect.element(garage.getByText("Garage")).toBeVisible();
			await expect.element(garage.getByText("1 equipment item")).toBeVisible();
			await expect.element(garage.getByText("Default")).not.toBeInTheDocument();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Home Gym" }),
			);
			await expect
				.element(page.getByRole("menuitem", { name: "Edit gym" }))
				.toBeVisible();
			await expect
				.element(page.getByRole("menuitem", { name: "Set as default" }))
				.not.toBeInTheDocument();
			await expect
				.element(page.getByRole("menuitem", { name: "Delete gym" }))
				.toBeVisible();
			await userEvent.keyboard("{Escape}");

			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Garage" }),
			);
			await userEvent.click(
				page.getByRole("menuitem", { name: "Set as default" }),
			);
			expect(hooks.setDefaultGym).toHaveBeenCalledWith("garage");
			await expect
				.element(dialog.getByText("Garage is now your default gym."))
				.toBeVisible();
			await expect
				.element(dialog.getByRole("button", { name: "Actions for Garage" }))
				.toHaveFocus();
		});

		it("edits a gym in the same overlay and returns focus to its actions", async () => {
			const { dialog } = await openEquipment();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Garage" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Edit gym" }));
			const form = page.getByRole("dialog", { name: "Edit gym" });
			await expect.element(form).toBeVisible();
			await expect.poll(() => page.getByRole("dialog").all()).toHaveLength(1);
			const name = form.getByRole("textbox", { name: "Gym name" });
			await expect.element(name).toHaveFocus();
			await expect.element(name).toHaveValue("Garage");
			await expect
				.element(form.getByRole("tablist", { name: "Profile sections" }))
				.not.toBeInTheDocument();

			await name.fill("Garage gym");
			await userEvent.keyboard("{Escape}");
			await expect.element(name).toHaveValue("Garage gym");
			hooks.updateGym.mockImplementationOnce(async (input: Gym) => {
				gyms = gyms.map((item) =>
					item.id === input.id ? { ...item, name: "Garage gym" } : item,
				);
				return { ...input };
			});
			await userEvent.click(form.getByRole("button", { name: "Save gym" }));
			expect(hooks.updateGym).toHaveBeenCalledWith({
				id: "garage",
				name: "Garage gym",
				equipmentIds: ["bench"],
			});
			const profileDialog = page.getByRole("dialog", { name: "Profile" });
			await expect
				.element(
					profileDialog.getByRole("button", { name: "Actions for Garage gym" }),
				)
				.toHaveFocus();
			await expect
				.element(profileDialog.getByText("Garage gym saved."))
				.toBeVisible();
		});

		it("validates a new gym, keeps its draft on dismissal and focuses the added row", async () => {
			const { dialog } = await openEquipment();
			await userEvent.click(dialog.getByRole("button", { name: "Add gym" }));
			const form = page.getByRole("dialog", { name: "Add gym" });
			await userEvent.click(form.getByRole("button", { name: "Add gym" }));
			const name = form.getByRole("textbox", { name: "Gym name" });
			await expect
				.element(name)
				.toHaveAccessibleDescription("Gym name is required");
			await expect.element(name).toHaveFocus();
			await name.fill("Travel");
			await userEvent.click(form.getByRole("button", { name: "Add gym" }));
			await expect
				.element(form.getByRole("textbox", { name: "Find equipment" }))
				.toHaveAccessibleDescription("Select at least one piece of equipment");
			await form.getByRole("textbox", { name: "Find equipment" }).fill("Bench");
			await userEvent.click(
				form.getByRole("button", { name: "Bench", exact: true }),
			);
			await userEvent.click(page.getByRole("button", { name: "Cancel edits" }));
			await expect
				.element(page.getByRole("dialog", { name: "Profile" }))
				.toBeVisible();
			await expect
				.element(page.getByRole("button", { name: "Add gym" }))
				.toHaveFocus();

			await userEvent.click(page.getByRole("button", { name: "Add gym" }));
			const again = page.getByRole("dialog", { name: "Add gym" });
			await again.getByRole("textbox", { name: "Gym name" }).fill("Travel");
			await again
				.getByRole("textbox", { name: "Find equipment" })
				.fill("Bench");
			await userEvent.click(
				again.getByRole("button", { name: "Bench", exact: true }),
			);
			hooks.createGym.mockImplementationOnce(
				async (input: { name: string; equipmentIds: string[] }) => {
					const created = gym("travel", input.name, input.equipmentIds);
					gyms = [...gyms, created];
					return created;
				},
			);
			await userEvent.click(again.getByRole("button", { name: "Add gym" }));
			expect(hooks.createGym).toHaveBeenCalledWith({
				name: "Travel",
				equipmentIds: ["bench"],
			});
			await expect
				.element(page.getByRole("button", { name: "Actions for Travel" }))
				.toHaveFocus();
		});

		it("keeps a failed add inline with the draft", async () => {
			hooks.createGym.mockRejectedValueOnce(new Error("Failed to create gym"));
			const { dialog } = await openEquipment();
			await userEvent.click(dialog.getByRole("button", { name: "Add gym" }));
			const form = page.getByRole("dialog", { name: "Add gym" });
			await form.getByRole("textbox", { name: "Gym name" }).fill("Travel");
			await form.getByRole("textbox", { name: "Find equipment" }).fill("Bench");
			await userEvent.click(
				form.getByRole("button", { name: "Bench", exact: true }),
			);
			await userEvent.click(form.getByRole("button", { name: "Add gym" }));
			await expect
				.element(form.getByText(/Failed to create gym\. Your changes are kept/))
				.toBeVisible();
			await expect
				.element(form.getByRole("textbox", { name: "Gym name" }))
				.toHaveValue("Travel");
		});

		it("keeps a failed save inline with the draft", async () => {
			hooks.updateGym.mockRejectedValueOnce(new Error("Failed to update gym"));
			const { dialog } = await openEquipment();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Garage" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Edit gym" }));
			const form = page.getByRole("dialog", { name: "Edit gym" });
			await form.getByRole("textbox", { name: "Gym name" }).fill("Shed");
			await userEvent.click(form.getByRole("button", { name: "Save gym" }));
			await expect
				.element(form.getByText(/Failed to update gym\. Your changes are kept/))
				.toBeVisible();
			await expect
				.element(form.getByRole("textbox", { name: "Gym name" }))
				.toHaveValue("Shed");
			await userEvent.click(
				form.getByRole("button", { name: "Cancel", exact: true }),
			);
			await expect
				.element(page.getByRole("button", { name: "Actions for Garage" }))
				.toHaveFocus();
		});

		it("confirms a named deletion and focuses a remaining gym", async () => {
			const { dialog } = await openEquipment();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Home Gym" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Delete gym" }));
			const confirm = page.getByRole("dialog", { name: "Delete Home Gym?" });
			await expect
				.element(
					confirm.getByText(
						/permanently removes Home Gym and its equipment list \(2 items\)/,
					),
				)
				.toBeVisible();
			await expect.element(confirm.getByText(/your default gym/)).toBeVisible();
			const cancel = confirm.getByRole("button", {
				name: "Cancel",
				exact: true,
			});
			await expect.element(cancel).toHaveFocus();
			await userEvent.click(cancel);
			await expect
				.element(page.getByRole("button", { name: "Actions for Home Gym" }))
				.toHaveFocus();

			await userEvent.click(
				page.getByRole("button", { name: "Actions for Home Gym" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Delete gym" }));
			hooks.deleteGym.mockRejectedValueOnce(new Error("Failed to delete gym"));
			await userEvent.click(page.getByRole("button", { name: "Delete gym" }));
			await expect
				.element(
					page.getByText(
						"Couldn't delete Home Gym. Nothing was removed; try again.",
					),
				)
				.toBeVisible();
			hooks.deleteGym.mockImplementationOnce(async (id: string) => {
				gyms = gyms.filter((item) => item.id !== id);
				return { success: true };
			});
			await userEvent.click(page.getByRole("button", { name: "Delete gym" }));
			expect(hooks.deleteGym).toHaveBeenLastCalledWith("home");
			await expect
				.element(page.getByRole("button", { name: "Actions for Garage" }))
				.toHaveFocus();
			await expect.element(page.getByText("Home Gym deleted.")).toBeVisible();
		});

		it("ignores close requests while a gym deletion is pending", async () => {
			let finish: () => void = () => undefined;
			hooks.deleteGym.mockReturnValueOnce(
				new Promise((resolve) => {
					finish = () => resolve({ success: true });
				}),
			);
			const { dialog } = await openEquipment();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Home Gym" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Delete gym" }));
			const confirm = page.getByRole("dialog", { name: "Delete Home Gym?" });
			await userEvent.click(
				confirm.getByRole("button", { name: "Delete gym" }),
			);
			await expect
				.element(confirm.getByRole("button", { name: "Cancel", exact: true }))
				.toBeDisabled();
			await userEvent.click(
				confirm.getByRole("button", { name: /^(Close|Cancel edits)$/ }),
			);
			await expect
				.element(confirm.getByRole("button", { name: "Deleting…" }))
				.toBeVisible();
			finish();
			await expect.element(page.getByText("Home Gym deleted.")).toBeVisible();
		});

		it("explains the last-gym guard without a final delete action", async () => {
			gyms = [gym("home", "Home Gym", ["rack"])];
			const { dialog } = await openEquipment();
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Home Gym" }),
			);
			await userEvent.click(page.getByRole("menuitem", { name: "Delete gym" }));
			const guard = page.getByRole("dialog", { name: "Delete Home Gym?" });
			await expect
				.element(
					guard.getByText(
						/is your only gym, so it can’t be deleted\. Add another gym first/,
					),
				)
				.toBeVisible();
			await expect
				.element(guard.getByRole("button", { name: "Delete gym" }))
				.not.toBeInTheDocument();
			await userEvent.click(guard.getByRole("button", { name: "Add gym" }));
			await expect
				.element(page.getByRole("dialog", { name: "Add gym" }))
				.toBeVisible();
			await userEvent.keyboard("{Escape}");
			await expect
				.element(page.getByRole("button", { name: "Add gym" }))
				.toHaveFocus();
			expect(hooks.deleteGym).not.toHaveBeenCalled();
		});

		it("offers Add gym from an empty list and reports a failed default inline", async () => {
			gyms = [];
			const { dialog } = await openEquipment();
			await expect.element(dialog.getByText(/^No gyms yet\./)).toBeVisible();
			await expect
				.element(dialog.getByRole("button", { name: "Add gym" }))
				.toBeVisible();

			gyms = [gym("home", "Home Gym", ["rack"]), gym("shed", "Shed", ["rack"])];
			hooks.setDefaultGym.mockRejectedValueOnce(new Error("offline"));
			await userEvent.click(dialog.getByRole("tab", { name: "Settings" }));
			await userEvent.click(dialog.getByRole("tab", { name: /^Equipment$/ }));
			await userEvent.click(
				dialog.getByRole("button", { name: "Actions for Shed" }),
			);
			await userEvent.click(
				page.getByRole("menuitem", { name: "Set as default" }),
			);
			await expect
				.element(
					dialog.getByText(
						"Couldn't set Shed as your default gym. Try again from its actions.",
					),
				)
				.toBeVisible();
		});
	});

	it("shows loading states for settings and gyms", async () => {
		hooks.useUserProfile.mockReturnValue(queryResult.loading());
		hooks.useGyms.mockReturnValue(queryResult.loading());
		const { dialog } = await openProfile();
		await expect.element(dialog.getByText("Loading settings…")).toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Save settings" }))
			.toBeDisabled();
		await userEvent.click(dialog.getByRole("tab", { name: "Equipment" }));
		await expect.element(dialog.getByText("Loading gyms…")).toBeVisible();
	});

	describe.each([
		{ failing: ["profile"] },
		{ failing: ["units"] },
		{ failing: ["profile", "units"] },
	])("when loading $failing for Settings fails", ({ failing }) => {
		const loadError = "Could not load your settings.";
		const loadRetry = "Retry loading settings";
		const bodies: Record<string, unknown> = {
			"/api/user-profile": profile,
			"/api/lookups/units": units,
		};
		const paths = Object.keys(bodies);
		const failingPaths = paths.filter((path) =>
			failing.some((name) => path.endsWith(name)),
		);
		const loaded: FetchAnswer = (url) =>
			createJsonSuccessResponse(bodies[url.pathname]);
		let api: ReturnType<typeof stubFetch>;

		/** Has later requests succeed. */
		function repair() {
			for (const path of paths) api.answer(path, loaded);
		}

		beforeEach(() => {
			api = stubFetch();
			repair();
			for (const path of failingPaths) api.answer(path, failWith());
			hooks.useUserProfile.mockImplementation(useUserProfile);
			hooks.useUnits.mockImplementation(useUnits);
		});

		afterEach(() => {
			focusManager.setFocused(undefined);
			vi.unstubAllGlobals();
		});

		async function openFailedSettings() {
			const onClose = vi.fn();
			const { dialog } = await openProfile(onClose, createTestQueryClient());
			const error = dialog.getByText(loadError);
			const retry = dialog.getByRole("button", { name: loadRetry });
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			return { dialog, error, retry, onClose };
		}

		const loading = () => page.getByText("Loading settings…");
		const defaults = () =>
			page.getByRole("group", { name: "Workout defaults" });

		it("shows an error with a retry instead of loading, and cannot be saved", async () => {
			const { dialog, retry } = await openFailedSettings();
			await expect.element(retry).toBeVisible();
			await expect.element(retry).toHaveAttribute("type", "button");
			await expect.element(loading()).not.toBeInTheDocument();
			await expect.element(defaults()).not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Save settings" }))
				.toBeDisabled();
		});

		it("shows the settings after a retry, keeping focus in the dialog and saving nothing", async () => {
			const { dialog, error, retry, onClose } = await openFailedSettings();
			const held = holdAnswer();
			for (const path of paths) api.answer(path, held);

			await retry.click();

			await expect.element(loading()).toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).toHaveFocus();
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");

			held.release(loaded);

			await expect.element(defaults()).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(loading()).not.toBeInTheDocument();
			await expect
				.element(
					dialog.getByRole("combobox", { name: "Default repetition unit" }),
				)
				.toHaveFocus();
			expect(hooks.updateProfile).not.toHaveBeenCalled();
			expect(onClose).not.toHaveBeenCalled();
		});

		it("keeps the focused retry when the retry fails", async () => {
			const { error, retry } = await openFailedSettings();
			const requests = api.calls().length;

			await retry.click();

			await expect
				.poll(() => api.calls())
				.toHaveLength(requests + failing.length);
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();
		});

		it("moves focus from the retry into the settings when a refetch on window focus succeeds", async () => {
			const { dialog, retry } = await openFailedSettings();
			retry.element().focus();
			repair();

			regainWindowFocus();

			await expect.element(defaults()).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(
					dialog.getByRole("combobox", { name: "Default repetition unit" }),
				)
				.toHaveFocus();
		});
	});

	describe("when the settings requests are refetched", () => {
		const PROFILE = "/api/user-profile";
		const UNITS = "/api/lookups/units";
		const profileLoaded = succeedWith(profile);
		const unitsLoaded = succeedWith(units);
		const failure = failWith();
		let api: ReturnType<typeof stubFetch>;

		/** Replaces the answers to the two settings requests. */
		function answerSettings(
			profileAnswer: FetchAnswer,
			unitsAnswer: FetchAnswer,
		) {
			api.answer(PROFILE, profileAnswer);
			api.answer(UNITS, unitsAnswer);
		}

		beforeEach(() => {
			api = stubFetch();
			answerSettings(profileLoaded, unitsLoaded);
			hooks.useUserProfile.mockImplementation(useUserProfile);
			hooks.useUnits.mockImplementation(useUnits);
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		const openWithClient = async () => {
			const client = createTestQueryClient({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			});
			const { dialog } = await openProfile(undefined, client);
			return { client, dialog };
		};

		it("keeps the form and unsaved changes when a background refetch fails", async () => {
			const { client, dialog } = await openWithClient();
			await userEvent.click(dialog.getByRole("radio", { name: "Dark" }));
			answerSettings(failure, failure);

			await client.refetchQueries();

			for (const key of [
				queryKeys.userProfile.current(),
				queryKeys.lookups.units(),
			]) {
				expect(client.getQueryState(key)?.status).toBe("error");
			}
			await expect
				.element(dialog.getByRole("radio", { name: "Dark" }))
				.toBeChecked();
			await expect
				.element(dialog.getByRole("button", { name: "Save settings" }))
				.toBeEnabled();
			await expect
				.element(dialog.getByText("Could not load your settings."))
				.not.toBeInTheDocument();
		});

		it("keeps the focused retry when one request recovers by itself while the other still loads", async () => {
			const firstUnits = holdAnswer();
			answerSettings(failure, firstUnits);
			const { client, dialog } = await openWithClient();
			const retry = dialog.getByRole("button", {
				name: "Retry loading settings",
			});
			await expect.element(retry).toBeVisible();
			(retry.element() as HTMLButtonElement).focus();
			api.answer(PROFILE, profileLoaded);

			await client.refetchQueries({
				queryKey: queryKeys.userProfile.current(),
			});

			await expect.element(dialog.getByText("Loading settings…")).toBeVisible();
			await expect.element(retry).toHaveFocus();

			firstUnits.release(unitsLoaded);

			await expect
				.element(
					dialog.getByRole("combobox", { name: "Default repetition unit" }),
				)
				.toHaveFocus();
			await expect.element(retry).not.toBeInTheDocument();
		});

		it("does not wait for a loaded request's refetch to show the settings after a retry", async () => {
			answerSettings(profileLoaded, failure);
			const { client, dialog } = await openWithClient();
			const retry = dialog.getByRole("button", {
				name: "Retry loading settings",
			});
			await expect.element(retry).toBeVisible();
			const held = holdAnswer();
			answerSettings(held, unitsLoaded);
			const refetch = client.refetchQueries({
				queryKey: queryKeys.userProfile.current(),
			});
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");

			await retry.click();

			await expect
				.element(dialog.getByRole("group", { name: "Workout defaults" }))
				.toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(dialog.getByText("Loading settings…"))
				.not.toBeInTheDocument();

			held.release(profileLoaded);
			await refetch;
		});
	});

	describe("when the profile loads as null", () => {
		const PROFILE = "/api/user-profile";
		const UNITS = "/api/lookups/units";
		let api: ReturnType<typeof stubFetch>;

		beforeEach(() => {
			api = stubFetch({
				[PROFILE]: succeedWith(null),
				[UNITS]: succeedWith(units),
			});
			hooks.useUserProfile.mockImplementation(useUserProfile);
			hooks.useUnits.mockImplementation(useUnits);
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		async function openUnavailableSettings() {
			const { dialog } = await openProfile(undefined, createTestQueryClient());
			const message = dialog.getByText(
				"Your profile is unavailable. Retry, or sign out and sign in again.",
			);
			const retry = dialog.getByRole("button", {
				name: "Retry loading settings",
			});
			await expect.element(message).toBeVisible();
			return { dialog, message, retry };
		}

		it("says the profile is unavailable and offers a retry instead of loading", async () => {
			const { dialog, retry } = await openUnavailableSettings();

			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect
				.element(dialog.getByText("Loading settings…"))
				.not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("group", { name: "Workout defaults" }))
				.not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Save settings" }))
				.toBeDisabled();
		});

		it("keeps loading until the units have loaded too", async () => {
			const held = holdAnswer();
			api.answer(UNITS, held);
			const client = createTestQueryClient();
			const { dialog } = await openProfile(undefined, client);
			await expect
				.poll(() => client.getQueryData(queryKeys.userProfile.current()))
				.toBeNull();
			const retry = dialog.getByRole("button", {
				name: "Retry loading settings",
			});

			await expect.element(dialog.getByText("Loading settings…")).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();

			held.release(succeedWith(units));

			await expect.element(retry).toBeVisible();
			await expect
				.element(dialog.getByText("Loading settings…"))
				.not.toBeInTheDocument();
		});

		it("keeps the focused retry, which can be pressed again, when the profile is still null", async () => {
			const { dialog, message, retry } = await openUnavailableSettings();
			const held = holdAnswer();
			api.answer(PROFILE, held);

			await retry.click();

			await expect.element(dialog.getByText("Loading settings…")).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(retry).toHaveFocus();

			held.release(succeedWith(null));

			await expect.element(message).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();

			const requests = api.calls(PROFILE).length;
			await retry.click();

			await expect.poll(() => api.calls(PROFILE)).toHaveLength(requests + 1);
		});

		it("shows the settings with focus on the first field when a retry finds the profile", async () => {
			const { dialog, message, retry } = await openUnavailableSettings();
			api.answer(PROFILE, succeedWith(profile));

			await retry.click();

			await expect
				.element(
					dialog.getByRole("combobox", { name: "Default repetition unit" }),
				)
				.toHaveFocus();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(message).not.toBeInTheDocument();
		});

		it("keeps the focused retry when a failed first load is retried and finds null", async () => {
			api.answer(PROFILE, failWith());
			const { dialog } = await openProfile(undefined, createTestQueryClient());
			const retry = dialog.getByRole("button", {
				name: "Retry loading settings",
			});
			await expect
				.element(dialog.getByText("Could not load your settings."))
				.toBeVisible();
			api.answer(PROFILE, succeedWith(null));

			await retry.click();

			await expect
				.element(dialog.getByText(/^Your profile is unavailable\./))
				.toBeVisible();
			await expect.element(retry).toHaveFocus();
		});
	});

	it("shows the gym list as loading while its first load is paused offline", async () => {
		const api = stubFetch({ "/api/gyms": succeedWith([]) });
		hooks.useGyms.mockImplementation(useGyms);
		onlineManager.setOnline(false);
		try {
			const { dialog } = await openProfile(undefined, createTestQueryClient());
			await userEvent.click(dialog.getByRole("tab", { name: "Equipment" }));

			const loading = dialog.getByText("Loading gyms…");
			const empty = dialog.getByText(/^No gyms yet\./);
			await expect.element(loading).toBeVisible();
			await expect.element(empty).not.toBeInTheDocument();
			expect(api.calls()).toEqual([]);

			onlineManager.setOnline(true);
			await expect.element(empty).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
		} finally {
			onlineManager.setOnline(true);
			vi.unstubAllGlobals();
		}
	});

	describe("when the gym list request fails", () => {
		const listError = "Could not load your gyms.";
		const listRetry = "Retry loading gyms";
		const GYM_LIST = "/api/gyms";
		const failure = failWith();
		// Reads `gyms` when asked, as a test may empty it
		const success: FetchAnswer = () => createJsonSuccessResponse(gyms);
		let api: ReturnType<typeof stubFetch>;

		beforeEach(() => {
			api = stubFetch({ [GYM_LIST]: failure });
			hooks.useGyms.mockImplementation(useGyms);
		});

		afterEach(() => {
			focusManager.setFocused(undefined);
			vi.unstubAllGlobals();
		});

		async function openFailedEquipment() {
			const client = createTestQueryClient();
			const { dialog } = await openProfile(undefined, client);
			await userEvent.click(dialog.getByRole("tab", { name: /^Equipment$/ }));
			const error = dialog.getByText(listError);
			const retry = dialog.getByRole("button", { name: listRetry });
			await expect.element(error).toBeVisible();
			return { client, dialog, error, retry };
		}

		it("says so and offers a retry instead of an empty list", async () => {
			const { dialog, retry } = await openFailedEquipment();
			await expect.element(retry).toBeVisible();
			await expect
				.element(dialog.getByText(/^No gyms yet\./))
				.not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("list", { name: "Gyms" }))
				.not.toBeInTheDocument();
		});

		it("shows loading during a retry, then the gyms with focus on Add gym", async () => {
			const { dialog, error, retry } = await openFailedEquipment();
			const retried = holdAnswer();
			api.answer(GYM_LIST, retried);
			const requests = api.calls().length;

			await retry.click();

			await expect.element(dialog.getByText("Loading gyms…")).toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).toHaveFocus();
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await userEvent.keyboard("{Enter}");
			expect(api.calls()).toHaveLength(requests + 1);

			retried.release(success);

			await expect
				.element(dialog.getByRole("list", { name: "Gyms" }))
				.toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(dialog.getByText("Loading gyms…"))
				.not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Add gym" }))
				.toHaveFocus();
		});

		it("shows the empty message when a retry finds no gyms", async () => {
			const { dialog, retry } = await openFailedEquipment();
			gyms = [];
			api.answer(GYM_LIST, success);

			await retry.click();

			await expect.element(dialog.getByText(/^No gyms yet\./)).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Add gym" }))
				.toHaveFocus();
		});

		it("keeps the retry when it fails again", async () => {
			const { error, retry } = await openFailedEquipment();

			await retry.click();

			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();
		});

		it("keeps the focused retry while the list is refetched on window focus", async () => {
			const { dialog, error, retry } = await openFailedEquipment();
			retry.element().focus();
			const refetched = holdAnswer();
			api.answer(GYM_LIST, refetched);

			regainWindowFocus();

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect
				.element(dialog.getByText("Loading gyms…"))
				.not.toBeInTheDocument();

			refetched.release(failure);

			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();
		});

		it("moves focus from the retry to Add gym when a refetch on window focus succeeds", async () => {
			const { dialog, retry } = await openFailedEquipment();
			retry.element().focus();
			api.answer(GYM_LIST, success);

			regainWindowFocus();

			await expect
				.element(dialog.getByRole("list", { name: "Gyms" }))
				.toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Add gym" }))
				.toHaveFocus();
		});

		it("keeps showing cached gyms when a refetch fails", async () => {
			api.answer(GYM_LIST, success);
			const client = createTestQueryClient({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			});
			const { dialog } = await openProfile(undefined, client);
			await userEvent.click(dialog.getByRole("tab", { name: /^Equipment$/ }));
			const list = dialog.getByRole("list", { name: "Gyms" });
			await expect.element(list).toBeVisible();
			api.answer(GYM_LIST, failure);

			await client.refetchQueries({ queryKey: queryKeys.gyms.list() });

			expect(client.getQueryState(queryKeys.gyms.list())?.status).toBe("error");
			await expect.element(list).toBeVisible();
			await expect.element(dialog.getByText(listError)).not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: listRetry }))
				.not.toBeInTheDocument();
		});
	});
});
