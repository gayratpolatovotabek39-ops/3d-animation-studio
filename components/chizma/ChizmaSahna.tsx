"use client";

/**
 * Chizma Sahna workspace.
 *
 * The Chizma Sahna engine (physics, characters, cameras, weather, scenario parser,
 * recording, Blender-style tools…) is a large plain-JS app built as ~75 parts that
 * share one script scope and one global THREE (r160). Porting it into React Three
 * Fiber would mean rewriting it, so it runs unchanged from `public/chizma/` inside an
 * iframe: it keeps its own renderer, loop and localStorage keys (`chizma_*`) and
 * cannot clash with the studio's Three.js instance.
 *
 * The 3D model files of the original site are intentionally NOT copied; the guard in
 * `public/chizma/index.html` answers their requests with 404 and explains why.
 */
export function ChizmaSahna() {
  return (
    <div className="relative min-h-0 flex-1 bg-ed-bg">
      <iframe
        // Relative, so it also works when the static export is hosted under a sub-path.
        src="chizma/index.html"
        title="Chizma Sahna"
        className="absolute inset-0 h-full w-full border-0"
        allow="fullscreen; autoplay; clipboard-write; camera; microphone"
        allowFullScreen
      />
    </div>
  );
}
