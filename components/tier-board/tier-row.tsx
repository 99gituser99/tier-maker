"use client";

import { useDndContext, useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CSSProperties } from "react";
import type { DropMarker } from "./types";
import type { BoardGame, BoardTier } from "@/lib/types";
import { SortableGameCard } from "./sortable-game-card";
import { toGameDragId, toLaneDropId, toTierDragId } from "./utils";

type TierRowProps = {
  tier: BoardTier;
  onRename: (tierId: string, name: string) => void;
  onColorChange: (tierId: string, color: string) => void;
  onDelete: (tierId: string) => void;
  marker: DropMarker;
  onDeleteGame: (game: BoardGame) => void;
  onPreviewGame: (game: BoardGame) => void;
  onRenameGame: (game: BoardGame) => void;
};

export function TierRow({
  tier,
  onRename,
  onColorChange,
  onDelete,
  marker,
  onDeleteGame,
  onPreviewGame,
  onRenameGame,
}: TierRowProps) {
  const { active } = useDndContext();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: toTierDragId(tier.id),
    data: {
      type: "tier",
      tierId: tier.id,
    },
  });

  const { setNodeRef: setLaneRef, isOver } = useDroppable({
    id: toLaneDropId(tier.id),
    data: {
      type: "lane",
      laneId: tier.id,
    },
  });

  const activeData = active?.data.current as
    | { type?: string; laneId?: string }
    | undefined;
  const isReceivingGame =
    activeData?.type === "game" && activeData.laneId !== tier.id;

  const containerStyle: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={containerStyle}
      className={`tier-row-shell ${isDragging ? "opacity-70" : ""}`}
    >
      <div className="tier-row-shell__label">
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="tier-handle"
          aria-label={`Змінити порядок рівня ${tier.name}`}
          {...attributes}
          {...listeners}
        >
          <span />
          <span />
          <span />
        </button>
        <input
          key={`${tier.id}:${tier.name}`}
          defaultValue={tier.name}
          onBlur={(event) => {
            const nextName = event.currentTarget.value.trim();

            if (nextName && nextName !== tier.name) {
              onRename(tier.id, nextName);
            } else {
              event.currentTarget.value = tier.name;
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            }

            if (event.key === "Escape") {
              event.currentTarget.value = tier.name;
              event.currentTarget.blur();
            }
          }}
          className="tier-row-shell__input"
          aria-label={`Назва рівня ${tier.name}`}
        />
        <input
          aria-label={`Колір рівня ${tier.name}`}
          className="h-7 w-7 cursor-pointer rounded border border-black/15 bg-transparent p-0"
          onChange={(event) => onColorChange(tier.id, event.currentTarget.value)}
          type="color"
          value={tier.color}
        />
        <div className="tier-row-shell__meta">
          <span>{tier.items.length} ігор</span>
          <button
            type="button"
            onClick={() => onDelete(tier.id)}
            className="tier-row-shell__delete"
          >
            Видалити
          </button>
        </div>
      </div>

      <div
        ref={setLaneRef}
        className={`tier-row-shell__lane ${isOver && isReceivingGame ? "tier-row-shell__lane--over" : ""}`}
      >
        <SortableContext
          items={tier.items.map((game) => toGameDragId(game.id))}
          strategy={rectSortingStrategy}
        >
          <div className="tier-row-shell__games">
            {tier.items.length === 0 ? (
              <div className="tier-row-shell__empty">Перетягніть гру сюди</div>
            ) : null}
            {tier.items.map((game, index) => (
              <SortableGameCard
                key={game.id}
                game={game}
                insertAfter={marker?.gameId === game.id ? marker.after : undefined}
                laneId={tier.id}
                index={index}
                style={{ width: 84 }}
                compact
                onDelete={onDeleteGame}
                onPreview={onPreviewGame}
                onRename={onRenameGame}
              />
            ))}
          </div>
        </SortableContext>
      </div>
    </article>
  );
}
