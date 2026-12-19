import type { BoardGame, BoardSnapshot, BoardTier } from "@/lib/types";

export type TierBoardProps = {
  initialSnapshot: BoardSnapshot;
};

export type DragPreview =
  | {
      type: "game";
      game: BoardGame;
    }
  | {
      type: "tier";
      tier: BoardTier;
    }
  | null;

export type DropMarker = { gameId: string; after: boolean } | null;
