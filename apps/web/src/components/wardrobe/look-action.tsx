"use client";

// What a player can do with one of TF2's own looks (look-view.tsx): unlock it,
// wear it, or read why not.
import type { SaleRules } from "@hype/contracts/commerce";
import type { WardrobeItemDto } from "@hype/contracts/wardrobe";

import { useSaleBlock } from "@/components/commerce/use-sale-block";
import { useMyWardrobe } from "@/components/commerce/use-site-shop";
import { QueryError } from "@/components/site/query-state";
import { useMe } from "@/hooks/use-me";

import { useUnlockWardrobe } from "./use-unlock-wardrobe";
import { useWearWardrobe } from "./use-wear-wardrobe";
import { UnlockAction } from "./wardrobe-dialog";

export function LookAction({
	item,
	onUnlocked,
	rules,
}: {
	item: WardrobeItemDto;
	onUnlocked: () => void;
	/** Who can unlock it and for how long (#1811). */
	rules?: SaleRules;
}) {
	const { data: me } = useMe();
	const mine = useMyWardrobe();
	const block = useSaleBlock(rules);
	const unlock = useUnlockWardrobe();
	const wear = useWearWardrobe();
	// Not "0 owned": a player who has it would be asked to buy it again.
	if (mine.isLoadingError) {
		return (
			<QueryError
				className="bg-tint"
				error={mine.error}
				onRetry={() => mine.refetch()}
				title="Couldn't check if you own this"
			/>
		);
	}
	const reading = Boolean(me) && mine.isPending;
	return (
		<UnlockAction
			// Who owns it can wear it whatever the rule: first know if they do.
			block={reading ? null : block}
			item={item}
			onUnlock={() => unlock.mutate(item, { onSuccess: onUnlocked })}
			onWear={(on) =>
				wear.mutate({ itemId: on ? item.id : null, kind: item.kind })
			}
			pending={unlock.isPending || reading}
			viewer={
				me
					? { balance: me.balances.credits, owned: mine.data?.owned ?? [] }
					: null
			}
			worn={mine.data?.equipped[item.kind] === item.id}
		/>
	);
}
