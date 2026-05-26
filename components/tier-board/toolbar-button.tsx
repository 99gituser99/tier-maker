type ToolbarButtonProps = {
  label: string;
  onClick: () => void;
  tone?: "neutral" | "accent" | "danger";
};

export function ToolbarButton({
  label,
  onClick,
  tone = "neutral",
}: ToolbarButtonProps) {
  const toneClass =
    tone === "accent"
      ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)]"
      : tone === "danger"
        ? "bg-[#ffe5e5] text-[#991b1b] hover:bg-[#ffd3d3]"
        : "bg-white text-[var(--ink)] hover:bg-[#f5f5f5]";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`compact-toolbar-button ${toneClass}`}
    >
      {label}
    </button>
  );
}
