import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import type { ReactNode } from "react";
import { ThemeSync } from "@/components/providers/theme-sync";
import { Toaster } from "@/components/ui/toaster";
import { Header } from "./header";

dayjs.extend(duration);
export const AppWrapper = ({
	children,
}: Readonly<{
	children: ReactNode;
}>): ReactNode => {
	return (
		<div className="flex min-h-dvh flex-col">
			<ThemeSync />
			<Header />
			{children}
			<Toaster />
		</div>
	);
};

export default AppWrapper;
