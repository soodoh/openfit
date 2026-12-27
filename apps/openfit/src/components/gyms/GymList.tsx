import type { UseQueryResult } from "@tanstack/react-query";
import {
	Dumbbell,
	MoreVertical,
	Pencil,
	Plus,
	Star,
	Trash2,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { GymListFeedback } from "@/components/exercises/GymEquipmentFeedback";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useSetDefaultGym } from "@/hooks";
import { useInlineRetry } from "@/hooks/use-inline-retry";
import type { Gym } from "@/lib/types";

/** Where focus lands when the list returns from an Add, Edit or Delete task. */
export type GymListFocus = { gymId: string } | "add" | undefined;

type Status = { message: string; error?: boolean };

function GymRow({
	gym,
	isDefault,
	triggerRef,
	onEdit,
	onDelete,
	onSetDefault,
}: {
	gym: Gym;
	isDefault: boolean;
	triggerRef: (node: HTMLButtonElement | null) => void;
	onEdit: () => void;
	onDelete: () => void;
	onSetDefault: () => void;
}) {
	const count = gym.equipmentIds.length;
	return (
		<li className="flex items-center gap-3 rounded-control border bg-card px-4 py-3">
			<div className="min-w-0 flex-1">
				<div className="flex flex-wrap items-center gap-2">
					<p className="truncate font-semibold">{gym.name}</p>
					{isDefault && (
						<Badge variant="secondary" className="gap-1">
							<Star aria-hidden="true" className="size-3" />
							Default
						</Badge>
					)}
				</div>
				<p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
					<Dumbbell aria-hidden="true" className="size-3.5" />
					{count} equipment {count === 1 ? "item" : "items"}
				</p>
			</div>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={triggerRef}
						variant="ghost"
						size="icon"
						className="size-11 shrink-0"
						aria-label={`Actions for ${gym.name}`}
					>
						<MoreVertical aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					collisionPadding={8}
					className="min-w-44"
				>
					<DropdownMenuItem onSelect={onEdit}>
						<Pencil aria-hidden="true" />
						Edit gym
					</DropdownMenuItem>
					{!isDefault && (
						<DropdownMenuItem onSelect={onSetDefault}>
							<Star aria-hidden="true" />
							Set as default
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						className="text-destructive-fg focus:text-destructive-fg"
						onSelect={onDelete}
					>
						<Trash2 aria-hidden="true" />
						Delete gym
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</li>
	);
}

/** Gyms under Profile → Equipment. Add, Edit and Delete are tasks that replace this list. */
export function GymList({
	gymsQuery,
	defaultGymId,
	focus,
	status: taskStatus,
	onAdd,
	onEdit,
	onDelete,
}: {
	gymsQuery: UseQueryResult<Gym[]>;
	defaultGymId: string | null | undefined;
	focus: GymListFocus;
	status?: string;
	onAdd: () => void;
	onEdit: (gym: Gym) => void;
	onDelete: (gym: Gym) => void;
}): ReactNode {
	const setDefaultGym = useSetDefaultGym();
	const addRef = useRef<HTMLButtonElement>(null);
	const triggers = useRef(new Map<string, HTMLButtonElement>());
	const [status, setStatus] = useState<Status | undefined>(
		taskStatus ? { message: taskStatus } : undefined,
	);

	const { data: gyms, isLoading, isFetching } = gymsQuery;
	const { retryRef, retrying, retry } = useInlineRetry({
		ready: gyms !== undefined,
		isFetching,
		refetch: gymsQuery.refetch,
		focusRef: addRef,
	});
	// Refetching a list with no data clears `isError`, which would drop a focused Retry
	const failed = gyms === undefined && gymsQuery.errorUpdateCount > 0;

	useEffect(() => {
		if (!focus) return;
		const target =
			focus === "add" ? addRef.current : triggers.current.get(focus.gymId);
		(target ?? addRef.current)?.focus();
	}, [focus]);

	const handleSetDefault = async (gym: Gym) => {
		setStatus({ message: `Setting ${gym.name} as your default gym…` });
		try {
			await setDefaultGym.mutateAsync(gym.id);
			setStatus({ message: `${gym.name} is now your default gym.` });
		} catch {
			setStatus({
				message: `Couldn't set ${gym.name} as your default gym. Try again from its actions.`,
				error: true,
			});
		}
	};

	return (
		<DialogBody className="space-y-4 px-6 py-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h3 className="text-base font-semibold">Gyms</h3>
					<p className="text-sm text-muted-foreground">
						Filter exercises by the equipment each gym has.
					</p>
				</div>
				<Button ref={addRef} type="button" onClick={onAdd}>
					<Plus aria-hidden="true" />
					Add gym
				</Button>
			</div>
			<InlineFeedback message={status?.message} error={status?.error} />
			<GymListFeedback
				list={{
					failed: failed && !retrying,
					isFetching,
					retryRef,
					retrying,
					retry,
				}}
			/>
			{isLoading && !failed && !retrying && (
				<p className="py-6 text-center text-sm text-muted-foreground">
					Loading gyms…
				</p>
			)}
			{!isLoading && gyms?.length === 0 && (
				<p className="rounded-control border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
					No gyms yet. Add a gym to filter exercises by available equipment.
				</p>
			)}
			{!isLoading && gyms && gyms.length > 0 && (
				<ul aria-label="Gyms" className="space-y-2">
					{gyms.map((gym) => (
						<GymRow
							key={gym.id}
							gym={gym}
							isDefault={defaultGymId === gym.id}
							triggerRef={(node) => {
								if (node) triggers.current.set(gym.id, node);
								else triggers.current.delete(gym.id);
							}}
							onEdit={() => onEdit(gym)}
							onDelete={() => onDelete(gym)}
							onSetDefault={() => void handleSetDefault(gym)}
						/>
					))}
				</ul>
			)}
		</DialogBody>
	);
}

export default GymList;
