import { useLocation } from "@tanstack/react-router";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import type { ReactNode } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { ThemeSync } from "@/components/providers/ThemeSync";
import { Toaster } from "@/components/ui/Toaster";
import { useCurrentSession } from "@/hooks/queries/use-sessions";
import { Header, ResumeWorkoutLink } from "./Header";
import { PrimaryNav } from "./PrimaryNav";

dayjs.extend(duration);
export const AppWrapper = ({
	children,
}: Readonly<{
	children: ReactNode;
}>): ReactNode => {
	const { isAuthenticated, isLoading: authPending } = useAuth();
	const pathname = useLocation({
		select: (location) => location.pathname.replace(/\/$/, ""),
	});
	const isLoginFlow = pathname === "/signin" || pathname === "/register";
	const signedIn = isAuthenticated && !isLoginFlow;
	const canResume = signedIn && pathname !== "/workout";
	const { data: currentSession } = useCurrentSession({ enabled: canResume });
	const showResume = canResume && Boolean(currentSession);

	return (
		<div className="flex min-h-dvh flex-col pb-(--shell-bottom)">
			<ThemeSync />
			<Header
				signedIn={signedIn}
				authPending={authPending}
				showResume={showResume}
			/>
			{children}
			{signedIn && (
				<div
					data-mobile-tabs=""
					data-resume={showResume ? "" : undefined}
					className="fixed inset-x-0 bottom-0 z-40 border-t bg-card ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] md:hidden"
				>
					{showResume && (
						<div className="flex h-(--shell-resume-row) items-center border-b px-3">
							<ResumeWorkoutLink mobile />
						</div>
					)}
					<PrimaryNav placement="bottom" />
				</div>
			)}
			<Toaster />
		</div>
	);
};

export default AppWrapper;
