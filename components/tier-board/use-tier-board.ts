"use client";

import {
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { startTransition, useRef, useState, type ChangeEvent } from "react";
import type { BoardGame, BoardSnapshot, BoardTier } from "@/lib/types";
import { requestJson } from "./api";
import { UNRANKED_LANE_ID } from "./constants";
import type { DragPreview } from "./types";
import {
  findGame,
  findLaneIdForGame,
  fromGameDragId,
  fromTierDragId,
  getLaneItems,
  moveGameInSnapshot,
  reorderTiersInSnapshot,
  resolveGameDestination,
  updateLaneItems,
} from "./utils";

export function useTierBoard(initialSnapshot: BoardSnapshot) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [activeDrag, setActiveDrag] = useState<DragPreview>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const dragRequestQueueRef = useRef<Promise<void>>(Promise.resolve());
  const dragMutationVersionRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 4,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const collisionDetectionStrategy: CollisionDetection = (args) => {
    const collisions = args.pointerCoordinates
      ? pointerWithin(args)
      : closestCorners(args);
    const activeData = args.active.data.current as { type?: string } | undefined;

    if (activeData?.type !== "game") {
      return collisions;
    }

    const cardCollisions = collisions.filter((collision) => {
      const collisionData = collision.data?.droppableContainer.data.current as
        | { type?: string }
        | undefined;

      return collisionData?.type === "game";
    });

    if (cardCollisions.length > 0) {
      return cardCollisions;
    }

    return collisions.filter((collision) => {
      const collisionData = collision.data?.droppableContainer.data.current as
        | { type?: string }
        | undefined;

      return collisionData?.type !== "tier";
    });
  };

  function queueDragRequest<T>(request: () => Promise<T>) {
    const queuedRequest = dragRequestQueueRef.current.then(request);

    dragRequestQueueRef.current = queuedRequest.then(
      () => undefined,
      () => undefined,
    );

    return queuedRequest;
  }

  async function reconcileDragMutation(mutationVersion: number) {
    try {
      const confirmedSnapshot = await requestJson<BoardSnapshot>("/api/state", {
        cache: "no-store",
      });

      if (mutationVersion === dragMutationVersionRef.current) {
        startTransition(() => {
          setSnapshot(confirmedSnapshot);
        });
      }
    } catch {
      // The optimistic state remains visible until the next successful change or reload.
    }
  }

  function applyOptimisticDragMutation({
    nextSnapshot,
    request,
  }: {
    nextSnapshot: BoardSnapshot;
    request: () => Promise<BoardSnapshot>;
  }) {
    const mutationVersion = ++dragMutationVersionRef.current;

    startTransition(() => {
      setSnapshot(nextSnapshot);
      setErrorMessage(null);
    });

    void queueDragRequest(request)
      .then((confirmedSnapshot) => {
        if (mutationVersion === dragMutationVersionRef.current) {
          startTransition(() => {
            setSnapshot(confirmedSnapshot);
          });
        }
      })
      .catch((error) => {
        if (mutationVersion === dragMutationVersionRef.current) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Не вдалося зберегти переміщення.",
          );
        }

        return reconcileDragMutation(mutationVersion);
      });
  }

  async function applyOptimisticMutation<T>({
    previousSnapshot,
    nextSnapshot,
    request,
    onSuccess,
  }: {
    previousSnapshot: BoardSnapshot;
    nextSnapshot: BoardSnapshot;
    request: () => Promise<T>;
    onSuccess?: (result: T) => void;
  }) {
    startTransition(() => {
      setSnapshot(nextSnapshot);
      setErrorMessage(null);
    });

    try {
      const result = await request();
      onSuccess?.(result);
    } catch (error) {
      setSnapshot(previousSnapshot);
      setErrorMessage(
        error instanceof Error ? error.message : "Не вдалося виконати дію.",
      );
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const activeId = String(event.active.id);
    const activeData = event.active.data.current as { type?: string } | undefined;

    if (activeData?.type === "game") {
      const gameId = fromGameDragId(activeId);

      if (!gameId) {
        return;
      }

      const game = findGame(snapshot, gameId);

      if (game) {
        setActiveDrag({
          type: "game",
          game,
        });
      }
    }

    if (activeData?.type === "tier") {
      const tierId = fromTierDragId(activeId);
      const tier = tierId
        ? snapshot.tiers.find((entry) => entry.id === tierId)
        : null;

      if (tier) {
        setActiveDrag({
          type: "tier",
          tier,
        });
      }
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDrag(null);

    if (!event.over) {
      return;
    }

    const activeData = event.active.data.current as { type?: string } | undefined;

    if (activeData?.type === "tier") {
      const activeTierId = fromTierDragId(String(event.active.id));
      const overTierId = fromTierDragId(String(event.over.id));

      if (!activeTierId || !overTierId || activeTierId === overTierId) {
        return;
      }

      const nextSnapshot = reorderTiersInSnapshot(
        snapshot,
        activeTierId,
        overTierId,
      );

      applyOptimisticDragMutation({
        nextSnapshot,
        request: () =>
          requestJson<BoardSnapshot>("/api/tiers/reorder", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              tierIds: nextSnapshot.tiers.map((tier) => tier.id),
            }),
          }),
      });

      return;
    }

    if (activeData?.type !== "game") {
      return;
    }

    const gameId = fromGameDragId(String(event.active.id));

    if (!gameId) {
      return;
    }

    const sourceLaneId = findLaneIdForGame(snapshot, gameId);

    if (!sourceLaneId) {
      return;
    }

    const rawDestination = resolveGameDestination(snapshot, event.over);

    if (!rawDestination) {
      return;
    }

    if (
      sourceLaneId === UNRANKED_LANE_ID &&
      rawDestination.laneId === UNRANKED_LANE_ID
    ) {
      return;
    }

    const destination =
      rawDestination.laneId === UNRANKED_LANE_ID
        ? {
            laneId: UNRANKED_LANE_ID,
            index: getLaneItems(snapshot, UNRANKED_LANE_ID).length,
          }
        : rawDestination;

    if (!destination || destination.index < 0) {
      return;
    }

    const nextSnapshot = moveGameInSnapshot(
      snapshot,
      gameId,
      destination.laneId,
      destination.index,
    );
    const nextIndex = getLaneItems(nextSnapshot, destination.laneId).findIndex(
      (game) => game.id === gameId,
    );

    if (nextIndex < 0) {
      return;
    }

    applyOptimisticDragMutation({
      nextSnapshot,
      request: () =>
        requestJson<BoardSnapshot>("/api/items/move", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            gameId,
            tierId:
              destination.laneId === UNRANKED_LANE_ID
                ? null
                : destination.laneId,
            position: nextIndex,
          }),
        }),
    });
  }

  function handleAddTier() {
    void requestJson<BoardTier>("/api/tiers", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    })
      .then((tier) => {
        setSnapshot((current) => ({
          ...current,
          tiers: [...current.tiers, { ...tier, items: [] }],
        }));
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof Error ? error.message : "Не вдалося створити рівень.",
        );
      });
  }

  function handleRenameTier(tierId: string, name: string) {
    const tier = snapshot.tiers.find((entry) => entry.id === tierId);

    if (!tier) {
      return;
    }

    updateTier(tierId, { name, color: tier.color });
  }

  function handleTierColorChange(tierId: string, color: string) {
    const tier = snapshot.tiers.find((entry) => entry.id === tierId);

    if (!tier) {
      return;
    }

    updateTier(tierId, { name: tier.name, color });
  }

  function updateTier(tierId: string, update: { name: string; color: string }) {
    const previousSnapshot = snapshot;
    const nextSnapshot = {
      ...snapshot,
      tiers: snapshot.tiers.map((tier) =>
        tier.id === tierId
          ? {
              ...tier,
              ...update,
            }
          : tier,
      ),
    };

    void applyOptimisticMutation({
      previousSnapshot,
      nextSnapshot,
      request: () =>
        requestJson(`/api/tiers/${tierId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(update),
        }),
    });
  }

  function handleDeleteTier(tierId: string) {
    const tier = snapshot.tiers.find((entry) => entry.id === tierId);

    if (!tier) {
      return;
    }

    const confirmed = window.confirm(
      `Видалити рівень "${tier.name}"? Усі його ігри повернуться до нерозподілених.`,
    );

    if (!confirmed) {
      return;
    }

    const previousSnapshot = snapshot;
    const nextSnapshot: BoardSnapshot = {
      ...snapshot,
      tiers: snapshot.tiers
        .filter((entry) => entry.id !== tierId)
        .map((entry, index) => ({
          ...entry,
          position: index,
        })),
      unranked: [...snapshot.unranked, ...tier.items],
    };

    void applyOptimisticMutation({
      previousSnapshot,
      nextSnapshot,
      request: () =>
        requestJson(`/api/tiers/${tierId}`, {
          method: "DELETE",
        }),
    });
  }

  function handleSyncPictures() {
    void requestJson<BoardSnapshot>("/api/images/sync", {
      method: "POST",
    })
      .then((nextSnapshot) => {
        setSnapshot(nextSnapshot);
        setErrorMessage(null);
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Не вдалося синхронізувати зображення.",
        );
      });
  }

  function handleUploadSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    void requestJson<BoardSnapshot>("/api/images/upload", {
      method: "POST",
      body: formData,
    })
      .then((nextSnapshot) => {
        setSnapshot(nextSnapshot);
        setErrorMessage(null);
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Не вдалося завантажити зображення.",
        );
      });
  }

  function handleImportSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    void file
      .text()
      .then((content) =>
        requestJson<BoardSnapshot>("/api/import", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: content,
        }),
      )
      .then((nextSnapshot) => {
        setSnapshot(nextSnapshot);
        setErrorMessage(null);
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof Error ? error.message : "Не вдалося імпортувати дані.",
        );
      });
  }

  function handleExport() {
    void fetch("/api/export")
      .then(async (response) => {
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(payload?.error ?? "Не вдалося експортувати дані.");
        }

        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `tier-list-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
      })
      .catch((error) => {
        setErrorMessage(
          error instanceof Error ? error.message : "Не вдалося експортувати дані.",
        );
      });
  }

  function handleDeleteGame(game: BoardGame) {
    const confirmed = window.confirm(
      `Видалити гру "${game.title ?? game.filename}"?`,
    );

    if (!confirmed) {
      return;
    }

    const previousSnapshot = snapshot;
    const sourceLaneId = findLaneIdForGame(snapshot, game.id);

    if (!sourceLaneId) {
      return;
    }

    const nextSnapshot = updateLaneItems(
      snapshot,
      sourceLaneId,
      getLaneItems(snapshot, sourceLaneId).filter(
        (entry) => entry.id !== game.id,
      ),
    );
    nextSnapshot.pictureStats = {
      databaseCount: Math.max(0, snapshot.pictureStats.databaseCount - 1),
      filesystemCount: Math.max(0, snapshot.pictureStats.filesystemCount - 1),
    };

    void applyOptimisticMutation({
      previousSnapshot,
      nextSnapshot,
      request: () =>
        requestJson<BoardSnapshot>(`/api/games/${game.id}`, {
          method: "DELETE",
        }),
      onSuccess: (result) => {
        setSnapshot(result);
      },
    });
  }

  async function handleRenameGame(gameId: string, title: string) {
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      setErrorMessage("Назва гри не може бути порожньою.");
      return false;
    }

    const previousSnapshot = snapshot;
    const nextSnapshot: BoardSnapshot = {
      ...snapshot,
      unranked: snapshot.unranked.map((game) =>
        game.id === gameId ? { ...game, title: trimmedTitle } : game,
      ),
      tiers: snapshot.tiers.map((tier) => ({
        ...tier,
        items: tier.items.map((game) =>
          game.id === gameId ? { ...game, title: trimmedTitle } : game,
        ),
      })),
    };

    startTransition(() => {
      setSnapshot(nextSnapshot);
      setErrorMessage(null);
    });

    try {
      await requestJson<{ title: string }>(`/api/games/${gameId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: trimmedTitle }),
      });
      return true;
    } catch (error) {
      setSnapshot(previousSnapshot);
      setErrorMessage(
        error instanceof Error ? error.message : "Не вдалося змінити назву гри.",
      );
      return false;
    }
  }

  return {
    activeDrag,
    collisionDetectionStrategy,
    errorMessage,
    handleAddTier,
    handleDeleteGame,
    handleDeleteTier,
    handleDragEnd,
    handleDragStart,
    handleExport,
    handleImportSelection,
    handleRenameTier,
    handleRenameGame,
    handleTierColorChange,
    handleSyncPictures,
    handleUploadSelection,
    importInputRef,
    search,
    sensors,
    setActiveDrag,
    setSearch,
    snapshot,
    uploadInputRef,
  };
}
