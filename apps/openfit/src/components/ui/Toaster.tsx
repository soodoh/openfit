import { DismissableLayerBranch } from "@radix-ui/react-dismissable-layer";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { type ReactNode, useRef, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { setToasterRegion } from "@/components/ui/ToasterFocusBranch";
import {
	getToastsServerSnapshot,
	getToastsSnapshot,
	setToastPaused,
	subscribeToasts,
	type ToastItem,
	type ToastVariant,
	toast,
} from "@/lib/toast";
import { cn } from "@/lib/utils";

const VARIANTS = {
	default: { icon: Info, className: "bg-popover text-popover-foreground" },
	success: {
		icon: CheckCircle2,
		className: "bg-completed-bg text-completed-fg",
	},
	destructive: {
		icon: AlertCircle,
		className: "bg-destructive-bg text-destructive-fg",
	},
} satisfies Record<ToastVariant, { icon: typeof Info; className: string }>;

function ToastCard({ item }: { item: ToastItem }): ReactNode {
	const interaction = useRef({ hovered: false, focused: false });
	const updateInteraction = (kind: "hovered" | "focused", active: boolean) => {
		interaction.current[kind] = active;
		setToastPaused(
			item.id,
			interaction.current.hovered || interaction.current.focused,
		);
	};
	const { icon: Icon, className } = VARIANTS[item.variant];
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Observe hover and focus within the notice to pause expiry; the card is not an action.
		<div
			data-state="open"
			className={cn(
				"tempo-overlay-enter pointer-events-auto flex flex-wrap items-start gap-x-2 rounded-control border p-2 shadow-raised",
				className,
			)}
			onPointerEnter={(event) => {
				if (event.pointerType !== "touch") updateInteraction("hovered", true);
			}}
			onPointerLeave={() => updateInteraction("hovered", false)}
			// A press leaves focus where it was; WebKit would otherwise drop it to the body.
			onMouseDown={(event) => event.preventDefault()}
			onFocus={() => updateInteraction("focused", true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget))
					updateInteraction("focused", false);
			}}
		>
			<Icon aria-hidden="true" className="mt-2.5 size-4 shrink-0" />
			<div className="min-w-24 flex-1 pt-1.5">
				<p className="text-sm font-medium leading-snug">{item.title}</p>
				{item.description && (
					<p className="mt-0.5 text-xs leading-relaxed">{item.description}</p>
				)}
			</div>
			{item.action && (
				<Button
					type="button"
					variant="outline"
					size="sm"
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
				className="size-9 shrink-0"
				onClick={() => toast.dismiss(item.id)}
			>
				<X />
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
		<>
			<div
				className="sr-only"
				role="status"
				// Open dialogs hide the rest of the page from assistive technology,
				// except what is marked as a live region.
				aria-live="polite"
				aria-atomic="false"
				aria-relevant="additions"
			>
				{toasts.map(({ id, title, description }) => (
					<p key={id}>{description ? `${title}. ${description}` : title}</p>
				))}
			</div>
			{/* Above dialogs, and part of them: pressing a notice doesn't close one. */}
			<DismissableLayerBranch asChild>
				<section
					ref={setToasterRegion}
					aria-label="Notifications"
					data-radix-aria-hidden-exclude=""
					className="pointer-events-none fixed z-60 ml-auto flex max-w-sm flex-col gap-2 left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] top-(--toast-top) bottom-[var(--toast-bottom,max(5rem+env(safe-area-inset-bottom),var(--shell-bottom)+0.5rem))]"
				>
					{toasts.map((item) => (
						<ToastCard key={item.id} item={item} />
					))}
				</section>
			</DismissableLayerBranch>
		</>
	);
}

export default Toaster;
