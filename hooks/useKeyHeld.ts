"use client";

import { useEffect, useState } from "react";

/** True while the given key (KeyboardEvent.key, e.g. "Control") is held down. */
export function useKeyHeld(key: string): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === key && setHeld(true);
    const up = (e: KeyboardEvent) => e.key === key && setHeld(false);
    const reset = () => setHeld(false); // avoid a "stuck" key after alt-tab
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, [key]);

  return held;
}
