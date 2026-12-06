import { useNavigate } from "@tanstack/react-router";
import { LogOut, Settings, Shield, User } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { ProfileModal } from "@/components/profile/profile-modal";
import { signOut, useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUserProfile } from "@/hooks";
export const AccountNavItem = (): ReactNode => {
	const { isAuthenticated } = useAuth();
	const navigate = useNavigate();
	const accountRef = useRef<HTMLButtonElement>(null);
	const [profileModalOpen, setProfileModalOpen] = useState(false);
	const { data: profile } = useUserProfile();
	const isAdmin = profile?.role === "ADMIN";
	// Don't render if not authenticated
	if (!isAuthenticated) {
		return null;
	}
	const handleSignOut = async () => {
		await signOut();
		void navigate({ to: "/signin" });
	};
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						className="size-11"
						aria-label="Account"
						ref={accountRef}
					>
						<User className="h-5 w-5" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{isAdmin && (
						<>
							<DropdownMenuItem onClick={() => void navigate({ to: "/admin" })}>
								<Shield className="mr-2 h-4 w-4" />
								<span>Admin</span>
							</DropdownMenuItem>
							<DropdownMenuSeparator />
						</>
					)}
					<DropdownMenuItem onClick={() => setProfileModalOpen(true)}>
						<Settings className="mr-2 h-4 w-4" />
						<span>Profile</span>
					</DropdownMenuItem>
					<DropdownMenuItem onClick={handleSignOut}>
						<LogOut className="mr-2 h-4 w-4" />
						<span>Logout</span>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>

			<ProfileModal
				open={profileModalOpen}
				returnFocusRef={accountRef}
				onClose={() => setProfileModalOpen(false)}
			/>
		</>
	);
};

export default AccountNavItem;
