"use client";

import { useState } from "react";

export function CopyUuidButton({ value, lang }: { value: string; lang: "es" | "en" }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button type="button" className="button-secondary chip-btn" onClick={() => void copy()}>
      {copied
        ? lang === "es"
          ? "UUID copiado"
          : "UUID copied"
        : lang === "es"
        ? "Copiar UUID"
        : "Copy UUID"}
    </button>
  );
}
