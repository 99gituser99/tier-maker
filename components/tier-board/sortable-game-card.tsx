"use client";
/* eslint-disable @next/next/no-img-element */

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CSSProperties } from "react";
import type { BoardGame } from "@/lib/types";
import { toGameDragId } from "./utils";

type SortableGameCardProps = {
  game: BoardGame;
  laneId: string;
  index: number;
  style?: CSSProperties;
  onDelete: (game: BoardGame) => void;
  compact?: boolean;
};

export function SortableGameCard({
  game,
  laneId,
  index,
  style,
  onDelete,
  compact = false,
}: SortableGameCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: toGameDragId(game.id),
    data: {
      type: "game",
      gameId: game.id,
      laneId,
    },
  });

  const finalStyle: CSSProperties = {
    ...style,
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  };

  return (
    <article
      ref={setNodeRef}
      style={finalStyle}
      className={`game-card relative text-left ${compact ? "game-card--compact" : ""} ${
        isDragging ? "opacity-40" : "opacity-100"
      }`}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onDelete(game);
        }}
        onPointerDown={(event) => event.stopPropagation()}
        className="game-card__delete"
        aria-label={`Видалити ${game.title ?? game.filename}`}
      >
        x
      </button>
      <div
        {...attributes}
        {...listeners}
        role="button"
        tabIndex={0}
        aria-label={`Перетягнути ${game.title ?? game.filename}`}
        data-index={index}
        className="cursor-grab active:cursor-grabbing"
      >
        <div className="game-card__image-wrap">
          <img
            src={`/api/pictures/${encodeURIComponent(game.filename)}`}
            alt={game.title ?? game.filename}
            loading="lazy"
            decoding="async"
            className="game-card__image"
          />
        </div>
        <div className="mt-1 space-y-0.5">
          <p className="line-clamp-2 text-[11px] font-semibold leading-4 text-[var(--ink)]">
            {game.title ?? game.filename}
          </p>
          {!compact ? (
            <p className="truncate font-mono text-[10px] text-[var(--muted)]">
              {game.filename}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
