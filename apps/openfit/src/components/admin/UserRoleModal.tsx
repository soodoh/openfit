import { Loader2 } from "lucide-react";
import { type RefObject, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Label } from "@/components/ui/Label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import { type Role, RoleEnum } from "@/db/schema/user-data";
import type { UserWithProfile } from "@/hooks";
import { useUpdateUserRole } from "@/hooks";

type UserRoleModalProps = {
	user: UserWithProfile | undefined;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
};

function isRole(value: string): value is Role {
	return value === RoleEnum.USER || value === RoleEnum.ADMIN;
}

export function UserRoleModal({
	user,
	onClose,
	returnFocusRef,
}: UserRoleModalProps) {
	const id = useId();
	const open = Boolean(user);
	const updateUserRoleMutation = useUpdateUserRole();
	const [role, setRole] = useState<Role>(RoleEnum.USER);
	const [error, setError] = useState<string | undefined>(undefined);
	const [isPending, setIsPending] = useState(false);
	// Reset form when modal opens
	useEffect(() => {
		if (open && user) {
			setRole(user.role);
			setError(undefined);
		}
	}, [open, user]);
	const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (!user || isPending) {
			return;
		}
		setError(undefined);
		setIsPending(true);
		try {
			await updateUserRoleMutation.mutateAsync({
				id: user.id,
				role,
			});
			onClose();
		} catch (caughtError) {
			setError(
				caughtError instanceof Error
					? caughtError.message
					: "Failed to update role",
			);
		} finally {
			setIsPending(false);
		}
	};
	const handleClose = () => {
		setError(undefined);
		onClose();
	};
	const hasChanged = user?.role !== role;
	return (
		<Dialog open={open} onOpenChange={handleClose}>
			<DialogContent
				dirty={isPending || role !== (user?.role ?? RoleEnum.USER)}
				returnFocusRef={returnFocusRef}
				className="sm:max-w-md"
			>
				<form onSubmit={handleSubmit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>Edit role</DialogTitle>
						<DialogDescription>
							Update the role for {user?.email}.
						</DialogDescription>
					</DialogHeader>

					<div className="grid gap-2">
						<Label htmlFor={`${id}-role`}>Role</Label>
						<Select
							value={role}
							onValueChange={(value) => {
								if (isRole(value)) {
									setRole(value);
								}
							}}
						>
							<SelectTrigger
								id={`${id}-role`}
								aria-describedby={`${id}-hint ${id}-feedback`}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="USER">User</SelectItem>
								<SelectItem value="ADMIN">Admin</SelectItem>
							</SelectContent>
						</Select>
						<p id={`${id}-hint`} className="text-xs text-muted-foreground">
							{role === "ADMIN"
								? "Admins can manage all global data and users"
								: "Users can only manage their own data"}
						</p>
						<InlineFeedback id={`${id}-feedback`} error message={error} />
					</div>

					<DialogFooter>
						<Button type="button" variant="outline" onClick={handleClose}>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={!hasChanged}
							aria-disabled={isPending || undefined}
							className="aria-disabled:opacity-70"
						>
							{isPending ? (
								<>
									<Loader2 aria-hidden="true" className="animate-spin" />
									Saving…
								</>
							) : (
								"Save changes"
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
export default UserRoleModal;
