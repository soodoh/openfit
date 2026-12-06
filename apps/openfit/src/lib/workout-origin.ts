const originLabels = {
	"/": "Dashboard",
	"/routines": "Routines",
	"/exercises": "Exercises",
	"/logs": "Logs",
	"/admin": "Admin",
} as const;

export type WorkoutOrigin = keyof typeof originLabels;

declare module "@tanstack/react-router" {
	interface HistoryState {
		workoutOrigin?: WorkoutOrigin;
	}
}

export function getWorkoutOrigin(pathname: string | undefined): WorkoutOrigin {
	const path = pathname === "/" ? pathname : pathname?.replace(/\/$/, "");
	return path && Object.hasOwn(originLabels, path)
		? (path as WorkoutOrigin)
		: "/";
}

export function getWorkoutBackLink(pathname: string | undefined) {
	const to = getWorkoutOrigin(pathname);
	return { to, label: `Back to ${originLabels[to]}` };
}
