"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useState, type FormEvent } from "react";
import type { BoardGame } from "@/lib/types";

type GamePreviewModalProps = {
  game: BoardGame;
  onClose: () => void;
};

type GameRenameModalProps = {
  game: BoardGame;
  onClose: () => void;
  onSave: (title: string) => Promise<boolean>;
};

function useEscapeKey(onClose: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);
}

export function GamePreviewModal({ game, onClose }: GamePreviewModalProps) {
  useEscapeKey(onClose);

  return (
    <div className="game-modal-backdrop" onMouseDown={onClose}>
      <section
        className="game-modal game-modal--preview"
        role="dialog"
        aria-modal="true"
        aria-label={`Перегляд зображення ${game.title ?? game.filename}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="game-modal__close"
          onClick={onClose}
          aria-label="Закрити"
        >
          ×
        </button>
        <img
          src={`/api/pictures/${encodeURIComponent(game.id)}`}
          alt={game.title ?? game.filename}
          className="game-modal__image"
        />
        <p className="game-modal__title">{game.title ?? game.filename}</p>
      </section>
    </div>
  );
}

export function GameRenameModal({
  game,
  onClose,
  onSave,
}: GameRenameModalProps) {
  const [title, setTitle] = useState(game.title ?? game.filename);
  const [isSaving, setIsSaving] = useState(false);

  useEscapeKey(onClose);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    const saved = await onSave(title);
    setIsSaving(false);

    if (saved) {
      onClose();
    }
  }

  return (
    <div className="game-modal-backdrop" onMouseDown={onClose}>
      <section
        className="game-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-rename-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="game-modal__close"
          onClick={onClose}
          aria-label="Закрити"
        >
          ×
        </button>
        <h2 id="game-rename-title">Змінити назву</h2>
        <form onSubmit={handleSubmit} className="game-modal__form">
          <label htmlFor={`game-title-${game.id}`}>Назва під зображенням</label>
          <input
            id={`game-title-${game.id}`}
            value={title}
            onChange={(event) => setTitle(event.currentTarget.value)}
            maxLength={160}
            autoFocus
          />
          <div className="game-modal__actions">
            <button type="button" onClick={onClose} disabled={isSaving}>
              Скасувати
            </button>
            <button type="submit" disabled={isSaving} className="game-modal__save">
              {isSaving ? "Збереження…" : "Зберегти"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
