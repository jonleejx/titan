import type { ReactNode } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { swipedTo } from "@/lib/swipe";

/** The edge of the screen belongs to the swipe back. */
const EDGE = 24;

/** What belongs to the open tab: a swipe to the side opens its neighbour. */
export function SwipeTabs<T extends string>({
	children,
	onChange,
	tabs,
	value,
}: {
	children: ReactNode;
	onChange: (value: T) => void;
	tabs: readonly T[];
	value: T;
}) {
	const swipe = Gesture.Pan()
		.activeOffsetX([-24, 24])
		.failOffsetY([-12, 12])
		.hitSlop({ left: -EDGE, right: -EDGE })
		.maxPointers(1)
		.runOnJS(true)
		.onEnd(({ translationX }, done) => {
			const next = done ? swipedTo(tabs, value, translationX) : undefined;
			if (next !== undefined) {
				onChange(next);
			}
		});
	return (
		<GestureDetector gesture={swipe} touchAction="pan-y">
			<View className="flex-1" collapsable={false}>
				{children}
			</View>
		</GestureDetector>
	);
}
