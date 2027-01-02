import Ionicons from "@expo/vector-icons/Ionicons";
import BottomSheet, {
	useBottomSheet,
	useBottomSheetInternal,
} from "@gorhom/bottom-sheet";
import { useThemeColor } from "heroui-native/hooks";
import {
	createContext,
	type ReactNode,
	use,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Modal,
	Pressable,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	KeyboardAvoidingView,
	KeyboardEvents,
} from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * It opens at half the screen and pulls up to nearly all of it, as on the
 * website (#6965); on a tablet no wider than a phone.
 */
const HEIGHTS = ["50%", "100%"];
const FULL = 1;
const TOP_GAP = 12;
const MAX_WIDTH = 560;
const RADIUS = 16;

const DrawerHeight = createContext({
	full: false,
	makeFull: () => {
		// Outside a drawer there is nothing to make taller.
	},
});

/** Whether the drawer around it has its full height, and how to get it. */
export const useDrawerHeight = () => use(DrawerHeight);

/** Lies over the whole screen until `onClose`. */
export function Overlay({
	children,
	onClose,
}: {
	children: ReactNode;
	onClose: () => void;
}) {
	return (
		<Modal
			animationType="fade"
			navigationBarTranslucent
			onRequestClose={onClose}
			statusBarTranslucent
			transparent
			visible
		>
			{children}
		</Modal>
	);
}

/**
 * The drawer inside an `Overlay`. A list in it is a `BottomSheetFlatList`: that
 * one scrolls at full height only, and below that a pull moves the drawer.
 */
export function DrawerPanel({
	children,
	onClose,
	title,
}: {
	children: ReactNode;
	onClose: () => void;
	title: string;
}) {
	const [muted, surface] = useThemeColor(["muted", "surface"]);
	const insets = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const sheet = useRef<BottomSheet>(null);
	const [full, setFull] = useState(false);
	const height = useMemo(
		() => ({ full, makeFull: () => sheet.current?.snapToIndex(FULL) }),
		[full]
	);

	// With the keyboard open, half a drawer would show next to nothing.
	useEffect(() => {
		const shown = KeyboardEvents.addListener("keyboardWillShow", () =>
			sheet.current?.snapToIndex(FULL)
		);
		return () => shown.remove();
	}, []);

	return (
		<GestureHandlerRootView style={{ flex: 1 }}>
			<KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
				<Pressable
					accessibilityLabel="Close"
					accessibilityRole="button"
					className="bg-black/50"
					onPress={onClose}
					style={StyleSheet.absoluteFill}
				/>
				{/* The drawer fills this, so the space of the keyboard is not in it. */}
				<View style={{ flex: 1, pointerEvents: "box-none" }}>
					<BottomSheet
						// Every part in it is read on its own.
						accessible={false}
						activeOffsetY={[-6, 6]}
						backgroundStyle={{
							backgroundColor: surface,
							borderTopLeftRadius: RADIUS,
							borderTopRightRadius: RADIUS,
						}}
						enableDynamicSizing={false}
						enablePanDownToClose
						// A swipe to the side is for the tabs in it (swipe-tabs.tsx).
						failOffsetX={[-12, 12]}
						handleComponent={null}
						index={0}
						onChange={(index) => setFull(index === FULL)}
						onClose={onClose}
						ref={sheet}
						snapPoints={HEIGHTS}
						style={{ marginHorizontal: Math.max(0, (width - MAX_WIDTH) / 2) }}
						topInset={insets.top + TOP_GAP}
					>
						<View accessibilityViewIsModal className="flex-1">
							<Pressable
								accessibilityLabel={full ? "Make it smaller" : "Make it bigger"}
								accessibilityRole="button"
								className="h-5 items-center justify-center"
								hitSlop={{ bottom: 8, top: 8 }}
								onPress={() => sheet.current?.snapToIndex(full ? 0 : FULL)}
							>
								<View className="h-1 w-9 rounded-full bg-muted/40" />
							</Pressable>
							<View className="flex-row items-center justify-between pl-4">
								<Text
									accessibilityRole="header"
									className="shrink font-semibold text-foreground"
								>
									{title}
								</Text>
								<Pressable
									accessibilityLabel="Close"
									accessibilityRole="button"
									className="h-11 w-12 items-center justify-center active:opacity-60"
									onPress={onClose}
								>
									<Ionicons color={muted} name="close" size={20} />
								</Pressable>
							</View>
							<DrawerHeight value={height}>{children}</DrawerHeight>
						</View>
					</BottomSheet>
				</View>
			</KeyboardAvoidingView>
		</GestureHandlerRootView>
	);
}

/**
 * Stands at the bottom of a `DrawerPanel`, in sight at both heights: what is in
 * a drawer is always as tall as the full one, so at half it moves up.
 */
export function DrawerFooter({ children }: { children: ReactNode }) {
	const insets = useSafeAreaInsets();
	const { animatedPosition } = useBottomSheet();
	const { animatedDetentsState } = useBottomSheetInternal();
	const lifted = useAnimatedStyle(() => {
		const half = animatedDetentsState.get().detents?.[0] ?? 0;
		const up = Math.min(Math.max(0, animatedPosition.get()), half);
		return { transform: [{ translateY: -up }] };
	});
	return (
		<Animated.View style={lifted}>
			<View className="bg-surface" style={{ paddingBottom: insets.bottom }}>
				{children}
			</View>
		</Animated.View>
	);
}
