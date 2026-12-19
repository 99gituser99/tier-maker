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
  insertAfter?: boolean;
  style?: CSSProperties;
  onDelete: (game: BoardGame) => void;
  onPreview: (game: BoardGame) => void;
  onRename: (game: BoardGame) => void;
  compact?: boolean;
};

export function SortableGameCard({
  game,
  laneId,
  index,
  insertAfter,
  style,
  onDelete,
  onPreview,
  onRename,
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
      data-insert-after={insertAfter}
      className={`game-card relative text-left ${compact ? "game-card--compact" : ""} ${
        isDragging ? "opacity-40" : "opacity-100"
      }`}
    >
      <div className="game-card__actions">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onPreview(game);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className="game-card__action"
          aria-label={`Переглянути зображення ${game.title ?? game.filename}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" />
            <circle cx="12" cy="12" r="2.5" />
          </svg>
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRename(game);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className="game-card__action"
          aria-label={`Змінити назву ${game.title ?? game.filename}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m4 16.5-.7 4.2 4.2-.7L19 8.5 15.5 5 4 16.5Z" />
            <path d="m13.8 6.7 3.5 3.5" />
          </svg>
        </button>
      </div>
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
            src={`/api/pictures/${encodeURIComponent(game.id)}`}
            alt={game.title ?? game.filename}
            draggable={false}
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
