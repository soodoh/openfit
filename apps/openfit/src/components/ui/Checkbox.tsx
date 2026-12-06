import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check, Minus } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

const Checkbox = React.forwardRef<
	React.ComponentRef<typeof CheckboxPrimitive.Root>,
	React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> & {
		glyphClassName?: string;
	}
>(({ className, glyphClassName, ...props }, ref) => (
	<CheckboxPrimitive.Root
		ref={ref}
		className={cn(
			"tempo-touch-target tempo-focus group/checkbox peer inline-grid size-6 shrink-0 place-items-center rounded-inset disabled:cursor-not-allowed disabled:text-muted-foreground",
			className,
		)}
		{...props}
	>
		<span
			aria-hidden="true"
			className={cn(
				"pointer-events-none grid size-4 place-items-center rounded-sm border border-input bg-background group-data-[state=checked]/checkbox:bg-primary group-data-[state=checked]/checkbox:text-primary-foreground group-data-[state=indeterminate]/checkbox:bg-primary group-data-[state=indeterminate]/checkbox:text-primary-foreground group-data-disabled/checkbox:bg-muted",
				glyphClassName,
			)}
		>
			<CheckboxPrimitive.Indicator className="group/indicator">
				<Check className="size-3 group-data-[state=indeterminate]/indicator:hidden" />
				<Minus className="hidden size-3 group-data-[state=indeterminate]/indicator:block" />
			</CheckboxPrimitive.Indicator>
		</span>
	</CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
export default Checkbox;
