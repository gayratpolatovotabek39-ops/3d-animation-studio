import { create } from "zustand";

export type PanelId = "library" | "properties" | "timeline" | "nodes";
interface EditorState {
  panels: Record<PanelId, boolean>;
  showGrid: boolean;
  showGizmo: boolean;

  // Timeline (playback is implemented in a later phase)
  currentFrame: number;
  frameStart: number;
  frameEnd: number;
  fps: number;
  playing: boolean;
  /** Object whose trajectory is being drawn in the viewport (click the ground to add points). */
  drawingPathFor: string | null;

  /** Record a key automatically after each move/rotate/scale. */
  autoKey: boolean;
  /** Viewport shows the active camera's view. */
  lookThrough: boolean;
  setLookThrough: (on: boolean) => void;
  /** Open Render dialog, if any. */
  renderDialog: "image" | "animation" | null;
  setRenderDialog: (dialog: "image" | "animation" | null) => void;
  projectName: string;
  setProjectName: (name: string) => void;
  setPlaying: (playing: boolean) => void;
  setAutoKey: (autoKey: boolean) => void;
  setFrameRange: (start: number, end: number) => void;
  /** "points": click to place points; "freehand": hold and draw a stroke. */
  pathTool: "points" | "freehand";
  setDrawingPathFor: (id: string | null, tool?: "points" | "freehand") => void;
  /**
   * Axis lock while placing / dragging path points (Blender: G then X / Y / Z):
   * new points only move along it from the selected point. null = free on the ground.
   */
  pathAxis: "x" | "y" | "z" | null;
  setPathAxis: (axis: "x" | "y" | "z" | null) => void;
  /** Face editing: the next click on this shape picks the face to pull / push. */
  facePickFor: string | null;
  setFacePickFor: (id: string | null) => void;
  togglePanel: (panel: PanelId) => void;
  toggleGrid: () => void;
  toggleGizmo: () => void;
  setFrame: (frame: number) => void;
}

export const useEditorStore = create<EditorState>()((set) => ({
  panels: { library: true, properties: true, timeline: true, nodes: false },
  showGrid: true,
  showGizmo: true,

  currentFrame: 1,
  frameStart: 1,
  frameEnd: 250,
  fps: 24,
  playing: false,
  autoKey: false,
  drawingPathFor: null,

  lookThrough: false,
  setLookThrough: (lookThrough) => set({ lookThrough }),
  renderDialog: null,
  setRenderDialog: (renderDialog) => set({ renderDialog, playing: false }),
  projectName: "Untitled",
  setProjectName: (projectName) => set({ projectName }),
  setPlaying: (playing) => set({ playing }),
  setAutoKey: (autoKey) => set({ autoKey }),
  setFrameRange: (start, end) =>
    set((s) => {
      const frameStart = Math.max(0, Math.round(start));
      const frameEnd = Math.max(frameStart + 1, Math.round(end));
      return { frameStart, frameEnd, currentFrame: Math.min(frameEnd, Math.max(frameStart, s.currentFrame)) };
    }),
  pathTool: "points",
  setDrawingPathFor: (drawingPathFor, pathTool = "points") => set({ drawingPathFor, pathTool, pathAxis: null }),
  pathAxis: null,
  setPathAxis: (pathAxis) => set({ pathAxis }),
  facePickFor: null,
  setFacePickFor: (facePickFor) => set({ facePickFor }),
  togglePanel: (panel) =>
    set((s) => ({ panels: { ...s.panels, [panel]: !s.panels[panel] } })),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleGizmo: () => set((s) => ({ showGizmo: !s.showGizmo })),
  setFrame: (frame) =>
    set((s) => ({
      currentFrame: Math.min(s.frameEnd, Math.max(s.frameStart, Math.round(frame))),
    })),
}));
