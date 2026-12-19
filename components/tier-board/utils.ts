import { closestCorners, pointerWithin, type CollisionDetection } from "@dnd-kit/core";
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

export function boardCollisions(snapshot: BoardSnapshot): CollisionDetection {
  return (args) => {
    const activeId = String(args.active.id);
    const gameId = fromGameDragId(activeId);
    const pointer = args.pointerCoordinates;
    const hits = pointer ? pointerWithin(args) : closestCorners(args);

    if (!gameId) {
      return hits.filter(({ id }) => fromTierDragId(String(id)));
    }
    if (!pointer) {
      return hits.filter(({ id }) => {
        const laneId = fromLaneDropId(String(id));
        return laneId
          ? getLaneItems(snapshot, laneId).length === 0
          : Boolean(fromGameDragId(String(id)));
      });
    }

    // Only consider cards in the lane under the pointer, including its gaps.
    const lane = hits.find(({ id }) => fromLaneDropId(String(id)));
    if (!lane) return [];
    const laneId = fromLaneDropId(String(lane.id))!;
    let nearest: string | undefined;
    let after = false;
    let rowDistance = Infinity;
    let columnDistance = Infinity;

    for (const container of args.droppableContainers) {
      const data = container.data.current;
      if (data?.type !== "game" || data.laneId !== laneId) continue;
      const rect = args.droppableRects.get(container.id);
      if (!rect) continue;

      const dy = Math.max(rect.top - pointer.y, pointer.y - rect.bottom, 0);
      const dx = pointer.x - (rect.left + rect.width / 2);
      if (dy < rowDistance || (dy === rowDistance && Math.abs(dx) < columnDistance)) {
        rowDistance = dy;
        columnDistance = Math.abs(dx);
        nearest = data.gameId;
        after = dx > 0;
      }
    }
    if (!nearest) return [lane];

    const items = getLaneItems(snapshot, laneId);
    const source = items.findIndex((game) => game.id === gameId);
    const target = items.findIndex((game) => game.id === nearest);
    if (target < 0) return [];
    const slot = target + Number(after);
    const index = slot - Number(source >= 0 && source < slot);

    // rectSortingStrategy expects the final index after removing the active card.
    if (source >= 0 && laneId !== UNRANKED_LANE_ID) {
      return [{ id: toGameDragId(items[index].id) }];
    }
    return [{
      id: toGameDragId(nearest),
      data: { marker: { gameId: nearest, after }, index },
    }];
  };
}
