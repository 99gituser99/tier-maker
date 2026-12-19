"use client";

import { useDroppable } from "@dnd-kit/core";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import type { DropMarker } from "./types";
import type { BoardGame } from "@/lib/types";
import { UNRANKED_LANE_ID } from "./constants";
import { DraggableGameCard } from "./draggable-game-card";
import { toLaneDropId } from "./utils";

type UnrankedSectionProps = {
  games: BoardGame[];
  search: string;
  onSearchChange: (value: string) => void;
  marker: DropMarker;
  onDeleteGame: (game: BoardGame) => void;
  onPreviewGame: (game: BoardGame) => void;
  onRenameGame: (game: BoardGame) => void;
};

export function UnrankedSection({
  games,
  search,
  onSearchChange,
  marker,
  onDeleteGame,
  onPreviewGame,
  onRenameGame,
}: UnrankedSectionProps) {
  const deferredSearch = useDeferredValue(search);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const { setNodeRef, isOver } = useDroppable({
    id: toLaneDropId(UNRANKED_LANE_ID),
    data: {
      type: "lane",
      laneId: UNRANKED_LANE_ID,
    },
  });

  const normalizedQuery = deferredSearch.trim().toLowerCase();
  const filteredGames = normalizedQuery
    ? games.filter((game) => {
        const label = `${game.title ?? ""} ${game.filename}`.toLowerCase();
        return label.includes(normalizedQuery);
      })
    : games;

  useEffect(() => {
    const node = viewportRef.current;

    if (!node) {
      return;
    }

    const updateMeasurements = () => {
      setViewportWidth(node.clientWidth);
      setViewportHeight(node.clientHeight);
      setScrollTop(node.scrollTop);
    };

    updateMeasurements();

    const resizeObserver = new ResizeObserver(updateMeasurements);
    resizeObserver.observe(node);
    node.addEventListener("scroll", updateMeasurements, { passive: true });

    return () => {
      resizeObserver.disconnect();
      node.removeEventListener("scroll", updateMeasurements);
    };
  }, [filteredGames.length]);

  const gap = 10;
  const minTileWidth = 112;
  const columns = Math.max(
    1,
    Math.floor((viewportWidth + gap) / (minTileWidth + gap)) || 1,
  );
  const cardWidth =
    viewportWidth > 0
      ? (viewportWidth - gap * (columns - 1)) / columns
      : minTileWidth;
  const cardHeight = cardWidth + 40;
  const rowHeight = cardHeight + gap;
  const totalRows = Math.ceil(filteredGames.length / columns);
  const overscanRows = 2;
  const visibleRowStart = Math.max(
    0,
    Math.floor(scrollTop / rowHeight) - overscanRows,
  );
  const visibleRows =
    Math.ceil((viewportHeight || 420) / rowHeight) + overscanRows * 2;
  const startIndex = visibleRowStart * columns;
  const endIndex = Math.min(
    filteredGames.length,
    (visibleRowStart + visibleRows) * columns,
  );
  const visibleGames = filteredGames.slice(startIndex, endIndex);

  return (
    <section className="compact-section">
      <div className="compact-section__header">
        <div className="compact-section__title">
          <strong>Нерозподілені</strong>
          <span>{filteredGames.length} ігор</span>
        </div>
        <input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Пошук"
          className="compact-search"
          aria-label="Пошук серед нерозподілених ігор"
        />
      </div>

      <div
        ref={(node) => {
          viewportRef.current = node;
          setNodeRef(node);
        }}
        className={`compact-unranked ${isOver ? "compact-unranked--over" : ""}`}
      >
        <div
          style={{
            height: Math.max(totalRows * rowHeight, 180),
            position: "relative",
          }}
        >
          {filteredGames.length === 0 ? (
            <div className="tier-row-shell__empty">
              За цим запитом ігор не знайдено
            </div>
          ) : null}
          {visibleGames.map((game, visibleIndex) => {
            const actualIndex = startIndex + visibleIndex;
            const row = Math.floor(actualIndex / columns);
            const column = actualIndex % columns;

            return (
              <DraggableGameCard
                key={game.id}
                game={game}
                insertAfter={marker?.gameId === game.id ? marker.after : undefined}
                laneId={UNRANKED_LANE_ID}
                index={actualIndex}
                onDelete={onDeleteGame}
                style={{
                  position: "absolute",
                  top: row * rowHeight,
                  left: column * (cardWidth + gap),
                  width: cardWidth,
                }}
                onPreview={onPreviewGame}
                onRename={onRenameGame}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
