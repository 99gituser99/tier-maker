"use client";
/* eslint-disable @next/next/no-img-element */

import { DndContext, DragOverlay } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import type { BoardGame } from "@/lib/types";
import { GamePreviewModal, GameRenameModal } from "./game-modal";
import { ToolbarButton } from "./toolbar-button";
import { TierRow } from "./tier-row";
import type { TierBoardProps } from "./types";
import { UnrankedSection } from "./unranked-section";
import { useTierBoard } from "./use-tier-board";
import { toTierDragId } from "./utils";

export function TierBoard({ initialSnapshot }: TierBoardProps) {
  const [previewGame, setPreviewGame] = useState<BoardGame | null>(null);
  const [renameGame, setRenameGame] = useState<BoardGame | null>(null);
  const {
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
    clearDrag,
    handleDragOver,
    marker,
    setSearch,
    snapshot,
    uploadInputRef,
  } = useTierBoard(initialSnapshot);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-3 px-2 py-3 sm:px-3 lg:px-4">
      <section className="compact-topbar">
        <div className="compact-topbar__title">
          <img
            src="/android-chrome-192x192.png"
            alt=""
            aria-hidden="true"
            className="h-9 w-9 rounded-md"
          />
          <h1>Tier-maker</h1>
        </div>

        <div className="compact-topbar__stats">
          <span>У базі: {snapshot.pictureStats.databaseCount}</span>
          <span>У папці: {snapshot.pictureStats.filesystemCount}</span>
          <span>Рівнів: {snapshot.tiers.length}</span>
          <span>Нерозподілені: {snapshot.unranked.length}</span>
        </div>

        <div className="compact-topbar__actions">
          <ToolbarButton
            label="Додати рівень"
            onClick={handleAddTier}
            tone="accent"
          />
          <ToolbarButton
            label="Синхронізувати"
            onClick={handleSyncPictures}
          />
          <ToolbarButton
            label="Завантажити"
            onClick={() => uploadInputRef.current?.click()}
          />
          <ToolbarButton label="Експорт" onClick={handleExport} />
          <ToolbarButton
            label="Імпорт"
            onClick={() => importInputRef.current?.click()}
          />
          <ThemeToggle />
        </div>

        {errorMessage ? <div className="compact-error">{errorMessage}</div> : null}

        <input
          ref={uploadInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.gif,.webp"
          className="hidden"
          onChange={handleUploadSelection}
        />
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportSelection}
        />
      </section>

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragMove={handleDragOver}
        onDragOver={handleDragOver}
        onDragCancel={clearDrag}
      >
        <section className="compact-board">
          <div className="compact-board__header">
            <strong>Список рівнів</strong>
            <span>
              Перетягуйте ігри між рядами або назад у нерозподілені
            </span>
          </div>

          <SortableContext
            items={snapshot.tiers.map((tier) => toTierDragId(tier.id))}
            strategy={rectSortingStrategy}
          >
            <div className="space-y-1.5">
              {snapshot.tiers.map((tier) => (
                <TierRow
                  key={tier.id}
                  tier={tier}
                  marker={marker}
                  onRename={handleRenameTier}
                  onColorChange={handleTierColorChange}
                  onDelete={handleDeleteTier}
                  onDeleteGame={handleDeleteGame}
                  onPreviewGame={setPreviewGame}
                  onRenameGame={setRenameGame}
                />
              ))}
            </div>
          </SortableContext>
        </section>

        <UnrankedSection
          games={snapshot.unranked}
          marker={marker}
          search={search}
          onSearchChange={setSearch}
          onDeleteGame={handleDeleteGame}
          onPreviewGame={setPreviewGame}
          onRenameGame={setRenameGame}
        />

        <DragOverlay dropAnimation={null}>
          {activeDrag?.type === "game" ? (
            <div className="game-card game-card--compact w-[84px] rotate-1 shadow-[0_14px_40px_rgba(15,23,42,0.2)]">
              <div className="game-card__image-wrap">
                <img
                  src={`/api/pictures/${encodeURIComponent(activeDrag.game.id)}`}
                  alt={activeDrag.game.title ?? activeDrag.game.filename}
                  className="game-card__image"
                />
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-4 text-[var(--ink)]">
                {activeDrag.game.title ?? activeDrag.game.filename}
              </p>
            </div>
          ) : null}
          {activeDrag?.type === "tier" ? (
            <div className="rounded-md border border-black/12 bg-white px-3 py-2 text-sm font-semibold text-[var(--ink)] shadow-[0_14px_30px_rgba(15,23,42,0.16)]">
              Переміщення рівня: {activeDrag.tier.name}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {previewGame ? (
        <GamePreviewModal
          game={previewGame}
          onClose={() => setPreviewGame(null)}
        />
      ) : null}
      {renameGame ? (
        <GameRenameModal
          game={renameGame}
          onClose={() => setRenameGame(null)}
          onSave={(title) => handleRenameGame(renameGame.id, title)}
        />
      ) : null}
    </div>
  );
}
