import { badgeOfPage, badgeOfRow } from "@hype/contracts/new-badges/registry";
import { cn } from "heroui-native/utils";
import { type ReactNode, useEffect, useState } from "react";
import { Text, View } from "react-native";

import { useNewMarks } from "@/hooks/use-new-marks";
import { type NewIn, newMarks } from "@/lib/new-marks";

/** Filled pill at the end of a row: a count, or the word "New". */
export function RowPill({ children }: { children: ReactNode }) {
	return (
		<View className="rounded-full bg-foreground px-2 py-0.5">
			<Text className="font-semibold text-background text-xs">{children}</Text>
		</View>
	);
}

/** Something new is inside. For the eye: the row or tab says it in words. */
export function NewDot({ className }: { className?: string }) {
	return (
		<View className={cn("size-2 rounded-full bg-foreground", className)} />
	);
}

/** The mark of a menu row. A count says to look inside too, so the dot gives way. */
export function RowMark({ counted, mark }: { counted: boolean; mark: NewIn }) {
	if (mark === "itself") {
		return <RowPill>New</RowPill>;
	}
	return mark === "inside" && !counted ? <NewDot /> : null;
}

/**
 * "New" at the thing itself: a setting (`anchor`) or a part of a screen
 * (`page`), both as the website names them. Showing it clears the marks that
 * led here; the word stays until the screen is left.
 */
export function NewHere({ anchor, page }: { anchor?: string; page?: string }) {
	const id =
		anchor === undefined ? badgeOfPage(page ?? "") : badgeOfRow(anchor);
	const fresh = useNewMarks().has(id ?? "");
	const [shown, setShown] = useState(false);
	if (fresh && !shown) {
		setShown(true);
	}
	useEffect(() => {
		if (fresh && id !== undefined) {
			newMarks.open([id]);
		}
	}, [fresh, id]);
	return shown ? <RowPill>New</RowPill> : null;
}
