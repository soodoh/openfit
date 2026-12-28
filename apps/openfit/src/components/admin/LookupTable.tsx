import { useRef, useState } from "react";
import { badgeVariants } from "@/components/ui/Badge";
import {
	useAdminLookupPaginated,
	useCreateLookup,
	useDeleteLookup,
	useUpdateLookup,
} from "@/hooks";
import type { AdminLookup } from "@/lib/types";
import { AdminCollection } from "./AdminCollection";
import { DeleteRecordDialog } from "./DeleteRecordDialog";
import { LookupFormModal } from "./LookupFormModal";
import { RecordActions } from "./RecordActions";
import { useAdminPaging } from "./use-admin-paging";

type LookupType =
	| "equipment"
	| "categories"
	| "muscleGroups"
	| "weightUnits"
	| "repetitionUnits";
type LookupTableProps = {
	title: string;
	singularTitle: string;
	description: string;
	lookupType: LookupType;
};
export function LookupTable({
	title,
	singularTitle,
	description,
	lookupType,
}: LookupTableProps) {
	const paging = useAdminPaging();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const triggerRef = useRef<HTMLElement | null>(null);
	const [formModalOpen, setFormModalOpen] = useState(false);
	const [editItem, setEditItem] = useState<AdminLookup | undefined>(undefined);
	const [deleteItem, setDeleteItem] = useState<AdminLookup | undefined>(
		undefined,
	);
	const query = useAdminLookupPaginated(lookupType, paging.params);
	const createLookupMutation = useCreateLookup();
	const updateLookupMutation = useUpdateLookup();
	const deleteLookupMutation = useDeleteLookup();
	const noun = singularTitle.toLowerCase();
	const handleCloseForm = () => {
		setFormModalOpen(false);
		setEditItem(undefined);
	};
	const handleFormSubmit = async (name: string) => {
		// biome-ignore lint/plugin: LookupFormModal's handleSubmit awaits this and shows the error.
		await (editItem
			? updateLookupMutation.mutateAsync({
					id: editItem.id,
					type: lookupType,
					name,
				})
			: createLookupMutation.mutateAsync({
					type: lookupType,
					name,
				}));
		handleCloseForm();
	};
	return (
		<>
			<AdminCollection
				title={title}
				description={description}
				headingRef={headingRef}
				add={{
					label: `Add ${noun}`,
					onAdd: (trigger) => {
						triggerRef.current = trigger;
						setEditItem(undefined);
						setFormModalOpen(true);
					},
				}}
				query={query}
				paging={paging}
				nameHeader="Name"
				getName={(item) => item.name}
				renderNameBadge={(item) =>
					item.builtIn ? (
						<span
							className={badgeVariants({
								variant: "outline",
								className: "ms-2 px-2 py-0",
							})}
						>
							Built-in
						</span>
					) : null
				}
				renderActions={(item) =>
					item.builtIn ? null : (
						<RecordActions
							name={item.name}
							editLabel={`Edit ${noun} ${item.name}`}
							onEdit={(trigger) => {
								triggerRef.current = trigger;
								setEditItem(item);
								setFormModalOpen(true);
							}}
							onDelete={(trigger) => {
								triggerRef.current = trigger;
								setDeleteItem(item);
							}}
						/>
					)
				}
			/>

			<LookupFormModal
				open={formModalOpen}
				onClose={handleCloseForm}
				title={singularTitle}
				item={editItem}
				onSubmit={handleFormSubmit}
				isPending={
					createLookupMutation.isPending || updateLookupMutation.isPending
				}
				returnFocusRef={triggerRef}
			/>

			<DeleteRecordDialog
				noun={noun}
				name={deleteItem?.name}
				returnFocusRef={triggerRef}
				onConfirm={async () => {
					if (deleteItem) {
						await deleteLookupMutation.mutateAsync({
							id: deleteItem.id,
							type: lookupType,
						});
					}
				}}
				onClose={(deleted) => {
					// The row and its menu are gone; continue from the collection heading.
					if (deleted) triggerRef.current = headingRef.current;
					setDeleteItem(undefined);
				}}
			/>
		</>
	);
}

export default LookupTable;
