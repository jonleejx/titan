import { SeasonBoardLoading } from "@/components/seasons/season-board-loading";
import { BoardLoading } from "@/components/stats/board-loading";
import { LoadingBlock } from "@/components/stats/loading-block";

export default function SeasonsLoading() {
	return (
		<BoardLoading id="seasons">
			<div className="space-y-10">
				{/* The season's banner (season-hero.tsx). */}
				<LoadingBlock className="h-[440px] rounded-3xl sm:h-[508px]" />
				<SeasonBoardLoading />
			</div>
		</BoardLoading>
	);
}
