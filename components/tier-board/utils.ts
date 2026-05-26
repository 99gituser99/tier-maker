import type { DragEndEvent } from "@dnd-kit/core";
import type { BoardGame, BoardSnapshot } from "@/lib/types";
import {
  GAME_PREFIX,
  LANE_PREFIX,
  TIER_PREFIX,
  UNRANKED_LANE_ID,
} from "./constants";

export function toGameDragId(gameId: string) {
  return `${GAME_PREFIX}${gameId}`;
}

export function toTierDragId(tierId: string) {
  return `${TIER_PREFIX}${tierId}`;
}

export function toLaneDropId(laneId: string) {
  return `${LANE_PREFIX}${laneId}`;
}

export function fromGameDragId(value: string) {
  return value.startsWith(GAME_PREFIX) ? value.slice(GAME_PREFIX.length) : null;
}

export function fromTierDragId(value: string) {
  return value.startsWith(TIER_PREFIX) ? value.slice(TIER_PREFIX.length) : null;
}

export function fromLaneDropId(value: string) {
  return value.startsWith(LANE_PREFIX) ? value.slice(LANE_PREFIX.length) : null;
}

export function getLaneItems(snapshot: BoardSnapshot, laneId: string) {
  if (laneId === UNRANKED_LANE_ID) {
    return snapshot.unranked;
  }

  return snapshot.tiers.find((tier) => tier.id === laneId)?.items ?? [];
}

export function findLaneIdForGame(snapshot: BoardSnapshot, gameId: string) {
  if (snapshot.unranked.some((game) => game.id === gameId)) {
    return UNRANKED_LANE_ID;
  }

  const tier = snapshot.tiers.find((entry) =>
    entry.items.some((game) => game.id === gameId),
  );

  return tier?.id ?? null;
}

export function updateLaneItems(
  snapshot: BoardSnapshot,
  laneId: string,
  items: BoardGame[],
) {
  if (laneId === UNRANKED_LANE_ID) {
    return {
      ...snapshot,
      unranked: items,
    };
  }

  return {
    ...snapshot,
    tiers: snapshot.tiers.map((tier) =>
      tier.id === laneId
        ? {
            ...tier,
            items,
          }
        : tier,
    ),
  };
}

export function moveGameInSnapshot(
  snapshot: BoardSnapshot,
  gameId: string,
  destinationLaneId: string,
  destinationIndex: number,
) {
  const sourceLaneId = findLaneIdForGame(snapshot, gameId);

  if (!sourceLaneId) {
    return snapshot;
  }

  const sourceItems = getLaneItems(snapshot, sourceLaneId);
  const sourceIndex = sourceItems.findIndex((game) => game.id === gameId);

  if (sourceIndex === -1) {
    return snapshot;
  }

  const movingGame = sourceItems[sourceIndex];
  const nextSourceItems = sourceItems.filter((game) => game.id !== gameId);

  if (sourceLaneId === destinationLaneId) {
    const clampedIndex = Math.min(
      Math.max(destinationIndex, 0),
      nextSourceItems.length,
    );
    const reordered = [...nextSourceItems];
    reordered.splice(clampedIndex, 0, movingGame);

    return updateLaneItems(snapshot, sourceLaneId, reordered);
  }

  const destinationItems = getLaneItems(snapshot, destinationLaneId);
  const nextDestinationItems = [...destinationItems];
  const clampedIndex = Math.min(
    Math.max(destinationIndex, 0),
    nextDestinationItems.length,
  );
  nextDestinationItems.splice(clampedIndex, 0, movingGame);

  const withoutSource = updateLaneItems(
    snapshot,
    sourceLaneId,
    nextSourceItems,
  );

  return updateLaneItems(
    withoutSource,
    destinationLaneId,
    nextDestinationItems,
  );
}

export function reorderTiersInSnapshot(
  snapshot: BoardSnapshot,
  activeTierId: string,
  overTierId: string,
) {
  const activeIndex = snapshot.tiers.findIndex(
    (tier) => tier.id === activeTierId,
  );
  const overIndex = snapshot.tiers.findIndex((tier) => tier.id === overTierId);

  if (activeIndex === -1 || overIndex === -1 || activeIndex === overIndex) {
    return snapshot;
  }

  const reordered = [...snapshot.tiers];
  const [movingTier] = reordered.splice(activeIndex, 1);
  reordered.splice(overIndex, 0, movingTier);

  return {
    ...snapshot,
    tiers: reordered.map((tier, index) => ({
      ...tier,
      position: index,
    })),
  };
}

export function findGame(snapshot: BoardSnapshot, gameId: string) {
  for (const game of snapshot.unranked) {
    if (game.id === gameId) {
      return game;
    }
  }

  for (const tier of snapshot.tiers) {
    for (const game of tier.items) {
      if (game.id === gameId) {
        return game;
      }
    }
  }

  return null;
}

export function resolveGameDestination(
  snapshot: BoardSnapshot,
  over: DragEndEvent["over"],
) {
  if (!over) {
    return null;
  }

  const overId = String(over.id);
  const currentData = (over.data.current ?? {}) as {
    type?: string;
    laneId?: string;
    gameId?: string;
    tierId?: string;
  };

  const laneIdFromDrop = fromLaneDropId(overId);

  if (laneIdFromDrop) {
    return {
      laneId: laneIdFromDrop,
      index: getLaneItems(snapshot, laneIdFromDrop).length,
    };
  }

  if (currentData.type === "lane" && currentData.laneId) {
    return {
      laneId: currentData.laneId,
      index: getLaneItems(snapshot, currentData.laneId).length,
    };
  }

  if (currentData.type === "game" && currentData.gameId) {
    const laneId = currentData.laneId;

    if (!laneId) {
      return null;
    }

    return {
      laneId,
      index: getLaneItems(snapshot, laneId).findIndex(
        (game) => game.id === currentData.gameId,
      ),
    };
  }

  const tierIdFromDrop = fromTierDragId(overId);
  const tierIdFromData =
    currentData.type === "tier" ? currentData.tierId : null;
  const tierId = tierIdFromDrop ?? tierIdFromData;

  if (tierId) {
    return {
      laneId: tierId,
      index: getLaneItems(snapshot, tierId).length,
    };
  }

  return null;
}
