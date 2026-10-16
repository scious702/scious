// The screen frame shared by every screen:
//
//   ┌──────────── top bar ────────────┐
//   │                                 │
//   │      stage (map / battle)       │
//   │                                 │
//   ├───────┬─────────────────┬───────┤
//   │ left  │     center      │ right │   ← command panel
//   └───────┴─────────────────┴───────┘
//
// Sizes live in CSS variables at the top of style.css (--panel-h, --panel-left-w,
// --panel-right-w). A screen only fills the slots; it never builds the frame.

export interface Stage {
  /** Same key on consecutive renders keeps the stage element and calls update(). */
  key: string;
  html?: string;
  mount?(el: HTMLElement): void;
  update?(el: HTMLElement): void;
  unmount?(): void;
}

export interface Frame {
  /** Written to data-screen on the frame for screen-specific CSS. */
  screen: string;
  top: string | null;
  stage: Stage;
  panel: { left?: string; center: string; right?: string };
  overlay?: string;
}

interface Slots {
  root: HTMLElement;
  top: HTMLElement;
  stage: HTMLElement;
  left: HTMLElement;
  center: HTMLElement;
  right: HTMLElement;
  overlay: HTMLElement;
}

let slots: Slots | null = null;
let currentStage: Stage | null = null;

const build = (app: HTMLElement): Slots => {
  app.innerHTML = `
    <div class="frame">
      <header class="frame-top"></header>
      <section class="frame-stage"></section>
      <section class="frame-panel">
        <div class="panel-slot panel-left"></div>
        <div class="panel-slot panel-center"></div>
        <div class="panel-slot panel-right"></div>
      </section>
      <div class="frame-overlay"></div>
    </div>`;
  const q = (selector: string) => app.querySelector<HTMLElement>(selector)!;
  return {
    root: q('.frame'),
    top: q('.frame-top'),
    stage: q('.frame-stage'),
    left: q('.panel-left'),
    center: q('.panel-center'),
    right: q('.panel-right'),
    overlay: q('.frame-overlay'),
  };
};

/** Replaces slot content only when it changed, so scroll positions survive re-renders. */
const lastHtml = new WeakMap<HTMLElement, string>();
const fill = (el: HTMLElement, html: string): void => {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
  el.scrollTop = 0;
};

export const renderFrame = (app: HTMLElement, frame: Frame): void => {
  slots ??= build(app);
  const s = slots;
  s.root.dataset.screen = frame.screen;
  s.root.classList.toggle('no-top', frame.top === null);
  s.root.classList.toggle('no-left', !frame.panel.left);
  s.root.classList.toggle('no-right', !frame.panel.right);
  fill(s.top, frame.top ?? '');
  fill(s.left, frame.panel.left ?? '');
  fill(s.center, frame.panel.center);
  fill(s.right, frame.panel.right ?? '');
  fill(s.overlay, frame.overlay ?? '');
  s.overlay.hidden = !frame.overlay;

  if (currentStage?.key === frame.stage.key && frame.stage.update) {
    currentStage = frame.stage;
    frame.stage.update(s.stage);
    return;
  }
  if (currentStage?.key === frame.stage.key && !frame.stage.mount && currentStage.html === frame.stage.html) return;
  currentStage?.unmount?.();
  currentStage = frame.stage;
  s.stage.innerHTML = frame.stage.html ?? '';
  frame.stage.mount?.(s.stage);
  frame.stage.update?.(s.stage);
};
