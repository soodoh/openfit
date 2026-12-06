import { Link } from "@tanstack/react-router";
import { Check, Menu, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { type ReactNode, useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spotter } from "@/components/ui/Spotter";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetTitle,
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
	// The preference is available only on the client. Keep the icon and trigger
	// stable until hydration so an early input cannot toggle an inert menu.
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);
	const currentTheme = resolveTheme(mounted ? theme : undefined);

	const handleSelectTheme = (nextTheme: ThemeOption) => {
		setTheme(nextTheme);
		if (isAuthenticated && profile) {
			updateUserProfile.mutate({ theme: nextTheme });
		}
	};

	return (
		<header className="border-b bg-card text-card-foreground">
			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl)">
				<nav className="flex flex-wrap items-center gap-y-2 py-3">
					<Link
						to="/"
						data-overlay-focus-fallback=""
						className="inline-flex min-h-11 items-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>
						<Spotter />
					</Link>
					<div className="ml-8 hidden flex-1 gap-8 md:flex">
						{navItems.map((item) => (
							<Link
								key={item.to}
								to={item.to}
								className="tempo-touch-target tempo-focus inline-flex items-center rounded-inset text-muted-foreground underline-offset-4 hover:text-primary-hover hover:underline"
								activeProps={{
									className:
										"text-primary underline underline-offset-4 font-semibold",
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
								className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-full bg-active-bg px-3 py-1.5 text-tempo-caption text-active-fg hover:underline"
								activeProps={{
									className: "underline underline-offset-4",
								}}
							>
								<span
									className="relative flex size-2 shrink-0"
									aria-hidden="true"
								>
									<span className="absolute inset-0 animate-ping rounded-full bg-current opacity-75" />
									<span className="relative size-full rounded-full bg-current" />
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
									disabled={!mounted}
									className="size-11"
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
									className="size-11 md:hidden"
								>
									<Menu className="h-5 w-5" />
									<span className="sr-only">Open navigation menu</span>
								</Button>
							</SheetTrigger>
							<SheetContent side="left" className="flex flex-col">
								<SheetTitle className="sr-only">Navigation menu</SheetTitle>
								<SheetDescription className="sr-only">
									Choose an OpenFit page.
								</SheetDescription>
								<nav
									aria-label="OpenFit pages"
									className="m-auto flex flex-col items-center gap-6 pt-12 text-center"
								>
									{navItems.map((item) => (
										<SheetClose asChild key={item.to}>
											<Link
												to={item.to}
												className="tempo-touch-target tempo-focus rounded-full px-5 py-2 text-2xl font-semibold text-foreground transition-colors hover:bg-muted"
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
