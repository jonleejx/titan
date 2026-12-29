import { cn } from "@hype/ui/lib/utils";
import { ListChecksIcon } from "lucide-react";

/**
 * Stands over the marks of the steps, beside the bar for all of them. It is no
 * ring, so it does not look like one more step. Decorative.
 */
export function TotalMark({ done }: { done: boolean }) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"inline-flex size-7 shrink-0 items-center justify-center rounded-full",
				done
					? "bg-success text-background"
					: "bg-tint-strong text-muted-foreground"
			)}
		>
			<ListChecksIcon className="size-4" />
		</span>
	);
}
