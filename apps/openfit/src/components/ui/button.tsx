import { Slot } from "@radix-ui/react-slot";
import type { VariantProps } from "class-variance-authority";
import { cva } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
	"tempo-touch-target tempo-focus inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control text-sm font-medium motion-safe:transition-[background-color] active:not-disabled:shadow-[inset_0_0_0_2px_currentColor] disabled:cursor-not-allowed disabled:border-input disabled:bg-muted disabled:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
	{
		variants: {
			variant: {
				default:
					"bg-primary text-primary-foreground hover:not-disabled:bg-primary-hover",
				destructive:
					"bg-destructive text-destructive-foreground hover:not-disabled:bg-destructive-hover",
				outline:
					"border border-input bg-background hover:not-disabled:bg-accent hover:not-disabled:text-accent-foreground",
				secondary:
					"bg-secondary text-secondary-foreground hover:not-disabled:bg-secondary/80",
				ghost:
					"hover:not-disabled:bg-accent hover:not-disabled:text-accent-foreground",
				link: "text-primary underline underline-offset-4",
			},
			size: {
				default: "h-10 px-4 py-2",
				sm: "h-9 px-3",
				lg: "h-11 px-8",
				icon: "h-10 w-10",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

export type ButtonProps = {
	asChild?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement> &
	VariantProps<typeof buttonVariants>;

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
	({ className, variant, size, asChild = false, ...props }, ref) => {
		const Comp = asChild ? Slot : "button";
		return (
			<Comp
				className={cn(buttonVariants({ variant, size }), className)}
				ref={ref}
				{...props}
			/>
		);
	},
);
Button.displayName = "Button";

export { Button, buttonVariants };
