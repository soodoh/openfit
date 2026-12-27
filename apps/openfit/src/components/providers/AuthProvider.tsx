import type { ReactNode } from "react";
import { createContext, useContext, useMemo, useState } from "react";
import { authClient } from "@/lib/auth-client";
// Re-export the session hook and other auth utilities
export const useSession = authClient.useSession;
export const signIn = authClient.signIn;
export const signUp = authClient.signUp;
export const signOut = authClient.signOut;
type AuthContextType = {
	isAuthenticated: boolean;
	isLoading: boolean;
	/** The session could not be read, so the visitor is neither signed in nor a guest. */
	sessionCheckFailed: boolean;
	/** A failed check is being made again, which reads as loading until it answers. */
	sessionCheckRetrying: boolean;
	/** Settles with the request, before the state above has necessarily rendered. */
	retrySessionCheck: () => Promise<void>;
};
const AuthContext = createContext<AuthContextType>({
	isAuthenticated: false,
	isLoading: true,
	sessionCheckFailed: false,
	sessionCheckRetrying: false,
	retrySessionCheck: async () => {},
});
export function useAuth(): AuthContextType {
	return useContext(AuthContext);
}
type AuthProviderProps = {
	children: ReactNode;
};
export function AuthProvider({ children }: AuthProviderProps) {
	const {
		data: session,
		error,
		isPending,
		isRefetching,
		refetch,
	} = useSession();
	// A failed refetch keeps a loaded session, and a 401 means signed out.
	const sessionCheckFailed =
		!session && Boolean(error) && error?.status !== 401;
	// The client drops the error when it checks again, so keep it until the answer
	const isChecking = isPending || isRefetching;
	const [lastCheckFailed, setLastCheckFailed] = useState(sessionCheckFailed);
	if (!isChecking && lastCheckFailed !== sessionCheckFailed) {
		setLastCheckFailed(sessionCheckFailed);
	}
	const sessionCheckRetrying = !session && isChecking && lastCheckFailed;
	const value = useMemo(
		() => ({
			isAuthenticated: Boolean(session),
			isLoading: isPending,
			sessionCheckFailed,
			sessionCheckRetrying,
			retrySessionCheck: async () => {
				await refetch();
			},
		}),
		[session, isPending, sessionCheckFailed, sessionCheckRetrying, refetch],
	);
	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
