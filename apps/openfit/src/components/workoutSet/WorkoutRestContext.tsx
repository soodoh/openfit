import { createContext, type ReactNode, useContext } from "react";

type StartRest = (seconds: number) => void;

// Routine days and finished sessions have no rest timer, so no provider either.
const StartRestContext = createContext<StartRest>(() => {});

/**
 * Lets the set rows of an active workout start its rest timer. It carries only
 * `start`, which must keep its identity: a value that changed as the timer counts
 * down would re-render every row.
 */
export function WorkoutRestProvider({
	start,
	children,
}: {
	start: StartRest;
	children: ReactNode;
}) {
	return <StartRestContext value={start}>{children}</StartRestContext>;
}

export const useStartRest = () => useContext(StartRestContext);
