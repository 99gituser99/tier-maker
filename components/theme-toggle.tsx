"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

const storageKey = "tier-maker-theme";

function getDocumentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(getDocumentTheme());
  }, []);

  const toggleTheme = () => {
    const nextTheme: Theme = getDocumentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    localStorage.setItem(storageKey, nextTheme);
    setTheme(nextTheme);
  };

  const nextThemeLabel = theme === "dark" ? "світлу" : "темну";

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={`Увімкнути ${nextThemeLabel} тему`}
      title={`Увімкнути ${nextThemeLabel} тему`}
    >
      {theme === "dark" ? "☀" : "☾"}
    </button>
  );
}
