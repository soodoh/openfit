import { useTheme } from "next-themes";
import { useEffect, useEffectEvent } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useUserProfile } from "@/hooks";
/**
 * Syncs the user's theme preference from the database to next-themes.
 * This runs when the user is authenticated and their profile is loaded, and
 * again only when the saved preference changes, so a newer choice on this
 * screen is not overwritten by the older saved one.
 */
export function ThemeSync() {
	const { isAuthenticated } = useAuth();
	// biome-ignore lint/plugin: the saved theme is not applied, so this device keeps the theme it has
	const { data: profile } = useUserProfile({ enabled: isAuthenticated });
	const { setTheme } = useTheme();
	// next-themes gives `setTheme` a new identity on every theme change.
	const applySavedTheme = useEffectEvent(setTheme);
	useEffect(() => {
		if (isAuthenticated && profile?.theme) {
			applySavedTheme(profile.theme);
		}
	}, [isAuthenticated, profile?.theme]);
	return null;
}

export default ThemeSync;
