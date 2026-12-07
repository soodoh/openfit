import {
	type ReactNode,
	type RefObject,
	useCallback,
	useState,
	useSyncExternalStore,
} from "react";
import { DeleteGymConfirmation } from "@/components/gyms/DeleteGymConfirmation";
import { GymForm } from "@/components/gyms/GymForm";
import { GymList, type GymListFocus } from "@/components/gyms/GymList";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { useGyms, useUserProfile } from "@/hooks";
import type { Gym } from "@/lib/types";
import { DataPortabilityPanel } from "./DataPortabilityPanel";
import { SettingsSection } from "./SettingsSection";
import { useProfileSettingsForm } from "./use-profile-settings-form";

type Section = "settings" | "equipment" | "data";
type Task =
	| { kind: "add" }
	| { kind: "edit"; gym: Gym }
	| { kind: "delete"; gym: Gym };

const SECTIONS: { value: Section; label: string }[] = [
	{ value: "settings", label: "Settings" },
	{ value: "equipment", label: "Equipment" },
	{ value: "data", label: "Data" },
];

const RAIL_QUERY = "(min-width: 40rem)";
function subscribeToRail(onChange: () => void) {
	const query = matchMedia(RAIL_QUERY);
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
}

function isSection(value: string): value is Section {
	return SECTIONS.some((section) => section.value === value);
}

function taskTitle(task: Task): string {
	if (task.kind === "add") return "Add gym";
	if (task.kind === "edit") return "Edit gym";
	return `Delete ${task.gym.name}?`;
}

function ProfileDialog({
	open,
	onClose,
	returnFocusRef,
}: {
	open: boolean;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode {
	const [section, setSection] = useState<Section>("settings");
	const [task, setTask] = useState<Task>();
	const [taskBusy, setTaskBusy] = useState(false);
	const [gymFocus, setGymFocus] = useState<GymListFocus>();
	const [gymStatus, setGymStatus] = useState<string>();
	const settings = useProfileSettingsForm({ onSaved: onClose });
	const { data: profile } = useUserProfile();
	const { data: gyms, isLoading: gymsLoading } = useGyms();
	const rail = useSyncExternalStore(
		subscribeToRail,
		() => matchMedia(RAIL_QUERY).matches,
		() => false,
	);

	const endTask = (focus: GymListFocus, status?: string) => {
		setTask(undefined);
		setTaskBusy(false);
		setGymFocus(focus);
		setGymStatus(status);
	};
	const cancelTask = () => {
		if (!task) return;
		endTask(task.kind === "add" ? "add" : { gymId: task.gym.id });
	};
	const handleBusyChange = useCallback((busy: boolean) => {
		setTaskBusy(busy);
	}, []);

	const handleOpenChange = (open: boolean) => {
		if (open) return;
		// Any close request from a gym task returns to the gym list first.
		if (task) cancelTask();
		else onClose();
	};

	let content: ReactNode;
	if (task?.kind === "add" || task?.kind === "edit") {
		const gym = task.kind === "edit" ? task.gym : undefined;
		content = (
			<GymForm
				gym={gym}
				onCancel={cancelTask}
				onDirtyChange={handleBusyChange}
				onSaved={(saved) =>
					endTask(
						{ gymId: saved.id },
						`${saved.name} ${gym ? "saved" : "added"}.`,
					)
				}
			/>
		);
	} else if (task?.kind === "delete") {
		const index = gyms?.findIndex((item) => item.id === task.gym.id) ?? -1;
		const neighbor = gyms?.[index + 1] ?? gyms?.[index - 1];
		content = (
			<DeleteGymConfirmation
				gym={task.gym}
				isLastGym={gyms?.length === 1}
				isDefault={profile?.defaultGymId === task.gym.id}
				onCancel={cancelTask}
				onAddGym={() => {
					setTaskBusy(false);
					setTask({ kind: "add" });
				}}
				onPendingChange={handleBusyChange}
				onDeleted={() =>
					endTask(
						neighbor ? { gymId: neighbor.id } : "add",
						`${task.gym.name} deleted.`,
					)
				}
			/>
		);
	} else {
		content = (
			<Tabs
				value={section}
				onValueChange={(value) => {
					if (isSection(value)) setSection(value);
				}}
				orientation={rail ? "vertical" : "horizontal"}
				className="flex min-h-0 flex-1 flex-col sm:flex-row"
			>
				<TabsList
					aria-label="Profile sections"
					className="mx-4 mt-3 grid shrink-0 grid-cols-3 sm:m-0 sm:flex sm:w-48 sm:flex-col sm:items-stretch sm:justify-start sm:rounded-none sm:border-e sm:bg-muted/40 sm:p-3"
				>
					{SECTIONS.map(({ value, label }) => {
						const unsaved = value === "settings" && settings.dirty;
						return (
							<TabsTrigger
								key={value}
								value={value}
								aria-label={unsaved ? `${label}, unsaved changes` : undefined}
								className="min-h-11 gap-1.5 sm:justify-start"
							>
								{label}
								{unsaved && (
									<span
										aria-hidden="true"
										className="size-2 rounded-full bg-primary"
									/>
								)}
							</TabsTrigger>
						);
					})}
				</TabsList>
				<div className="flex min-h-0 flex-1 flex-col">
					{settings.dirty && section !== "settings" && (
						<div className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-inset border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
							<p>Settings has unsaved changes.</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setSection("settings")}
							>
								Review settings
							</Button>
						</div>
					)}
					<TabsContent
						value="settings"
						forceMount
						className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
					>
						<SettingsSection form={settings} onCancel={onClose} />
					</TabsContent>
					<TabsContent
						value="equipment"
						forceMount
						className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
					>
						<GymList
							gyms={gyms}
							isLoading={gymsLoading}
							defaultGymId={profile?.defaultGymId}
							focus={gymFocus}
							status={gymStatus}
							onAdd={() => setTask({ kind: "add" })}
							onEdit={(gym) => setTask({ kind: "edit", gym })}
							onDelete={(gym) => setTask({ kind: "delete", gym })}
						/>
					</TabsContent>
					<TabsContent
						value="data"
						forceMount
						className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
					>
						<DataPortabilityPanel />
					</TabsContent>
				</div>
			</Tabs>
		);
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				mobile="tall"
				dirty={task ? taskBusy : settings.dirty || settings.pending}
				returnFocusRef={returnFocusRef}
				className="flex flex-col gap-0 overflow-hidden p-0 sm:h-[44rem] sm:max-w-[56rem]"
			>
				<DialogHeader className="shrink-0 border-b px-6 pt-5 pb-4">
					<p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
						{task ? "Profile · Equipment" : "Your account"}
					</p>
					<DialogTitle className="text-xl font-bold tracking-tight wrap-anywhere">
						{task ? taskTitle(task) : "Profile"}
					</DialogTitle>
					<DialogDescription className={task ? "sr-only" : undefined}>
						{task
							? "Changes to this gym return you to the gym list."
							: "Workout defaults, appearance, gyms and your data."}
					</DialogDescription>
				</DialogHeader>
				{content}
			</DialogContent>
		</Dialog>
	);
}

export const ProfileModal = ({
	open,
	onClose,
	returnFocusRef,
}: {
	open: boolean;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode => {
	// Each opening starts fresh on Settings; closing keeps the content mounted for its exit motion.
	const [opened, setOpened] = useState({ open, count: 0 });
	if (opened.open !== open) {
		setOpened({ open, count: opened.count + (open ? 1 : 0) });
	}
	return (
		<ProfileDialog
			key={opened.count}
			open={open}
			onClose={onClose}
			returnFocusRef={returnFocusRef}
		/>
	);
};

export default ProfileModal;
