import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, Settings, Shield, User } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { ProfileModal } from "@/components/profile/profile-modal";
import { signOut } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useUpdateUserProfile } from "@/hooks/mutations/use-user-profile-mutations";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { ThemeMenuOptions } from "./theme-menu-options";

export const AccountNavItem = (): ReactNode => {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const accountRef = useRef<HTMLButtonElement>(null);
	const [profileModalOpen, setProfileModalOpen] = useState(false);
	const { data: profile } = useUserProfile();
	const updateProfile = useUpdateUserProfile();
	const handleSignOut = async () => {
		const result = await signOut();
		if (result.error) return;
		queryClient.clear();
		void navigate({ to: "/signin" });
	};
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						className="size-11 md:w-auto md:px-3"
						aria-label="Account"
						ref={accountRef}
					>
						<User className="size-5" aria-hidden="true" />
						<span className="hidden md:inline">Account</span>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="min-w-44">
					<DropdownMenuItem onSelect={() => setProfileModalOpen(true)}>
						<Settings aria-hidden="true" />
						Profile
					</DropdownMenuItem>
					{profile?.role === "ADMIN" && (
						<DropdownMenuItem onSelect={() => void navigate({ to: "/admin" })}>
							<Shield aria-hidden="true" />
							Admin
						</DropdownMenuItem>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuLabel>Appearance</DropdownMenuLabel>
					<ThemeMenuOptions
						disabled={!profile || updateProfile.isPending}
						onSelect={(theme) => updateProfile.mutate({ theme })}
					/>
					<DropdownMenuSeparator />
					<DropdownMenuItem onSelect={() => void handleSignOut()}>
						<LogOut aria-hidden="true" />
						Sign out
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
