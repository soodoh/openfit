import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { LogOut, Settings, Shield, User } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { ProfileModal } from "@/components/profile/ProfileModal";
import { signOut } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { useUpdateUserProfile } from "@/hooks/mutations/use-user-profile-mutations";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { toast } from "@/lib/toast";
import { ThemeMenuOptions } from "./ThemeMenuOptions";

export const AccountNavItem = (): ReactNode => {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const accountRef = useRef<HTMLButtonElement>(null);
	const [profileModalOpen, setProfileModalOpen] = useState(false);
	// biome-ignore lint/plugin: the account menu has no Admin item and its appearance options are disabled
	const { data: profile } = useUserProfile();
	const updateProfile = useUpdateUserProfile();
	const handleSignOut = async () => {
		const result = await signOut();
		if (result.error) return;
		queryClient.clear();
		// Load Sign in afresh: a client-side visit can still see the old
		// session and redirect to `/`, which now keeps guests on the landing.
		window.location.assign("/signin");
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
						onSelect={(theme) =>
							updateProfile.mutate(
								{ theme },
								{
									// The menu has closed, so only a toast would be seen.
									onError: (error) =>
										toast.error({
											title: "Couldn't save your theme",
											description: error.message,
										}),
								},
							)
						}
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
