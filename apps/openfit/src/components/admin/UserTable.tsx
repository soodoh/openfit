import { useRef, useState } from "react";
import type { UserWithProfile } from "@/hooks";
import { useAdminUsersPaginated } from "@/hooks";
import { cn } from "@/lib/utils";
import { AdminCollection, type AdminColumn } from "./AdminCollection";
import { RecordActions } from "./RecordActions";
import { UserRoleModal } from "./UserRoleModal";
import { useAdminPaging } from "./use-admin-paging";

const columns: Array<AdminColumn<UserWithProfile>> = [
	{
		header: "Role",
		cell: (user) => (
			<span
				className={cn(
					"inline-flex rounded-full px-2 text-xs font-semibold leading-5",
					user.role === "ADMIN"
						? "bg-active-bg text-active-fg"
						: "bg-secondary text-secondary-foreground",
				)}
			>
				{user.role === "ADMIN" ? "Admin" : "User"}
			</span>
		),
	},
];

export function UserTable() {
	const paging = useAdminPaging();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const triggerRef = useRef<HTMLElement | null>(null);
	const [editUser, setEditUser] = useState<UserWithProfile | undefined>(
		undefined,
	);
	const query = useAdminUsersPaginated(paging.params);
	return (
		<>
			<AdminCollection
				title="Users"
				description="Review user roles and update existing access."
				headingRef={headingRef}
				query={query}
				paging={paging}
				nameHeader="Email"
				getName={(user) => user.email}
				columns={columns}
				renderActions={(user) => (
					<RecordActions
						name={user.email}
						editText="Edit role"
						editLabel={`Edit role for ${user.email}`}
						onEdit={(trigger) => {
							triggerRef.current = trigger;
							setEditUser(user);
						}}
					/>
				)}
			/>

			<UserRoleModal
				user={editUser}
				onClose={() => setEditUser(undefined)}
				returnFocusRef={triggerRef}
			/>
		</>
	);
}

export default UserTable;
