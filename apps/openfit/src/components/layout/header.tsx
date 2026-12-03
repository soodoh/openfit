import { Link } from "@tanstack/react-router";
import { Image } from "@unpic/react";
import { Check, Menu, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import type { ReactNode } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetTrigger,
} from "@/components/ui/sheet";
import {
	useCurrentSession,
	useUpdateUserProfile,
	useUserProfile,
} from "@/hooks";
import { AccountNavItem } from "./account-nav-item";

const navItems = [
	{ to: "/routines", label: "Routines" },
	{ to: "/exercises", label: "Exercises" },
	{ to: "/logs", label: "Logs" },
] as const;

type ThemeOption = "light" | "dark" | "system";

const THEME_OPTIONS: ReadonlyArray<{
	value: ThemeOption;
	label: string;
	icon: typeof Sun;
}> = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
];

function resolveTheme(theme: string | undefined): ThemeOption {
	if (theme === "light" || theme === "dark" || theme === "system") {
		return theme;
	}
	return "system";
}

function ThemeToggleIcon({ theme }: { theme: ThemeOption }): ReactNode {
	if (theme === "light") {
		return <Sun className="h-5 w-5" />;
	}
	if (theme === "dark") {
		return <Moon className="h-5 w-5" />;
	}
	return <Monitor className="h-5 w-5" />;
}

export const Header = (): ReactNode => {
	const { isAuthenticated } = useAuth();
	const { data: currentSession } = useCurrentSession({
		enabled: isAuthenticated,
	});
	const { data: profile } = useUserProfile({ enabled: isAuthenticated });
	const updateUserProfile = useUpdateUserProfile();
	const { theme, setTheme } = useTheme();
	const currentTheme = resolveTheme(theme);

	const handleSelectTheme = (nextTheme: ThemeOption) => {
		setTheme(nextTheme);
		if (isAuthenticated && profile) {
			updateUserProfile.mutate({ theme: nextTheme });
		}
	};

	return (
		<header className="bg-primary text-primary-foreground">
			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl)">
				<nav className="flex items-center py-4">
					<Link to="/">
						<Image
							src="/logo.svg"
							alt="OpenFit logo"
							width={40}
							height={40}
							layout="fixed"
						/>
					</Link>
					<div className="ml-8 hidden flex-1 gap-8 md:flex">
						{navItems.map((item) => (
							<Link
								key={item.to}
								to={item.to}
								className="text-primary-foreground/85 underline-offset-4 transition-colors hover:text-primary-foreground hover:underline"
								activeProps={{
									className:
										"text-primary-foreground underline underline-offset-4 font-semibold",
								}}
							>
								{item.label}
							</Link>
						))}
					</div>
					<div className="ml-auto flex items-center gap-1.5 sm:gap-2">
						{isAuthenticated && currentSession && (
							<Link
								to="/workout"
								aria-label="Active Workout"
								className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-primary-foreground ring-1 ring-emerald-400/40 transition-colors hover:bg-emerald-500/30"
								activeProps={{
									className:
										"inline-flex items-center gap-2 rounded-full bg-emerald-500/30 px-3 py-1.5 text-xs font-semibold text-primary-foreground ring-1 ring-emerald-300/70",
								}}
							>
								<span
									className="relative flex h-2 w-2 shrink-0"
									aria-hidden="true"
								>
									<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
									<span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
								</span>
								<span className="hidden sm:inline">Active Workout</span>
								<span className="sm:hidden">Workout</span>
							</Link>
						)}

						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label="Change theme"
									className="text-primary-foreground hover:bg-primary-foreground/10"
								>
									<ThemeToggleIcon theme={currentTheme} />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								{THEME_OPTIONS.map((option) => {
									const Icon = option.icon;
									const isSelected = currentTheme === option.value;
									return (
										<DropdownMenuItem
											key={option.value}
											onClick={() => handleSelectTheme(option.value)}
										>
											<Icon className="mr-2 h-4 w-4" />
											<span className="flex-1">{option.label}</span>
											{isSelected && <Check className="ml-2 h-4 w-4" />}
										</DropdownMenuItem>
									);
								})}
							</DropdownMenuContent>
						</DropdownMenu>

						<Sheet>
							<SheetTrigger asChild>
								<Button
									variant="ghost"
									size="icon"
									className="text-primary-foreground hover:bg-primary-foreground/10 md:hidden"
								>
									<Menu className="h-5 w-5" />
									<span className="sr-only">Open navigation menu</span>
								</Button>
							</SheetTrigger>
							<SheetContent side="left" className="flex flex-col">
								<nav className="flex h-full flex-col items-center justify-center gap-6 text-center">
									{navItems.map((item) => (
										<SheetClose asChild key={item.to}>
											<Link
												to={item.to}
												className="rounded-full px-5 py-2 text-2xl font-semibold text-foreground transition-colors hover:bg-muted"
												activeProps={{
													className:
														"rounded-full bg-primary/10 px-5 py-2 text-2xl font-semibold text-primary",
												}}
											>
												{item.label}
											</Link>
										</SheetClose>
									))}
								</nav>
							</SheetContent>
						</Sheet>
						<AccountNavItem />
					</div>
				</nav>
			</div>
		</header>
	);
};

export default Header;
