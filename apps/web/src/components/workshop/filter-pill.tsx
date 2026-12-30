import { Badge } from "@hype/ui/components/badge";
import { XIcon } from "lucide-react";

/** A filter in use: pressing it, also from the keyboard, takes it off. */
export function FilterPill({
	label,
	onRemove,
}: {
	label: string;
	onRemove: () => void;
}) {
	return (
		<Badge
			className="pointer-coarse:min-h-[44px] cursor-pointer pointer-coarse:px-3 hover:bg-secondary/80"
			onClick={onRemove}
			render={
				<button aria-label={`Remove the filter ${label}`} type="button" />
			}
			variant="secondary"
		>
			{label}
			<XIcon />
		</Badge>
	);
}
