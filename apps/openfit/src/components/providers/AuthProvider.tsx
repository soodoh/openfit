import type { ReactNode } from "react";
import { createContext, useContext, useMemo } from "react";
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
	retrySessionCheck: () => void;
};
const AuthContext = createContext<AuthContextType>({
	isAuthenticated: false,
	isLoading: true,
	sessionCheckFailed: false,
	retrySessionCheck: () => {},
});
export function useAuth(): AuthContextType {
	return useContext(AuthContext);
}
type AuthProviderProps = {
	children: ReactNode;
};
export function AuthProvider({ children }: AuthProviderProps) {
	const { data: session, error, isPending, refetch } = useSession();
	const value = useMemo(
		() => ({
			isAuthenticated: Boolean(session),
			isLoading: isPending,
			// A failed refetch keeps a loaded session, and a 401 means signed out.
			sessionCheckFailed: !session && Boolean(error) && error?.status !== 401,
			retrySessionCheck: () => void refetch(),
		}),
		[session, error, isPending, refetch],
	);
	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
