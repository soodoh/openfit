import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { type ReactNode, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
	getToastsServerSnapshot,
	getToastsSnapshot,
	subscribeToasts,
	type ToastItem,
	type ToastVariant,
	toast,
} from "@/lib/toast";
import { cn } from "@/lib/utils";

const VARIANT_STYLES: Record<ToastVariant, string> = {
	default: "bg-background text-foreground border-border",
	success:
		"bg-background text-foreground border-emerald-500/40 dark:border-emerald-400/40",
	destructive:
		"bg-destructive text-destructive-foreground border-destructive/80",
};

function ToastIcon({ variant }: { variant: ToastVariant }): ReactNode {
	if (variant === "destructive") {
		return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />;
	}
	if (variant === "success") {
		return (
			<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
		);
	}
	return <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />;
}

function ToastCard({ item }: { item: ToastItem }): ReactNode {
	const isDestructive = item.variant === "destructive";
	return (
		<div
			role={isDestructive ? "alert" : "status"}
			className={cn(
				"pointer-events-auto flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg transition-all",
				VARIANT_STYLES[item.variant],
			)}
		>
			<ToastIcon variant={item.variant} />
			<div className="min-w-0 flex-1">
				<p className="text-sm font-medium leading-snug">{item.title}</p>
				{item.description && (
					<p
						className={cn(
							"mt-0.5 text-xs leading-relaxed",
							isDestructive
								? "text-destructive-foreground/90"
								: "text-muted-foreground",
						)}
					>
						{item.description}
					</p>
				)}
			</div>
			{item.action && (
				<Button
					type="button"
					variant={isDestructive ? "secondary" : "outline"}
					size="sm"
					className="h-7 shrink-0 px-2.5 text-xs"
					onClick={() => {
						void item.action?.onClick();
						toast.dismiss(item.id);
					}}
				>
					{item.action.label}
				</Button>
			)}
			<Button
				type="button"
				variant="ghost"
				size="icon"
				aria-label="Dismiss notification"
				className={cn(
					"h-6 w-6 shrink-0",
					isDestructive
						? "text-destructive-foreground/80 hover:bg-destructive-foreground/10 hover:text-destructive-foreground"
						: "text-muted-foreground hover:text-foreground",
				)}
				onClick={() => toast.dismiss(item.id)}
			>
				<X className="h-3.5 w-3.5" />
			</Button>
		</div>
	);
}

export function Toaster(): ReactNode {
	const toasts = useSyncExternalStore(
		subscribeToasts,
		getToastsSnapshot,
		getToastsServerSnapshot,
	);

	return (
		<section
			aria-label="Notifications"
			aria-live="polite"
			className="pointer-events-none fixed top-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 sm:top-auto sm:right-6 sm:bottom-20"
		>
			{toasts.map((item) => (
				<ToastCard key={item.id} item={item} />
			))}
		</section>
	);
}

export default Toaster;
