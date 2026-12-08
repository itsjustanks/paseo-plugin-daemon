import { Platform } from "react-native";

export function focusFirstControl(container: unknown) {
  if (Platform.OS !== "web") return;
  const node = container as { querySelector(selector: string): { focus(): void } | null } | null;
  node?.querySelector('button:not(:disabled), [role="button"][tabindex="0"], [role="checkbox"][tabindex="0"]')?.focus();
}

export function reviewKeyboardNavigation() {
  if (Platform.OS !== "web") return;
  // The host's composer pill invokes actions synchronously and does not pass the press event.
  const event = window.event;
  const keyboard = event instanceof KeyboardEvent && (event.key === "Enter" || event.key === " ");
  const keyboardClick = event instanceof MouseEvent && event.type === "click" && event.detail === 0;
  if (!keyboard && !keyboardClick) return;
  const origin = event?.target instanceof Element && event.target.closest('button, [role="button"]');
  if (!origin) return;
  const doc = origin.ownerDocument;
  const canFocus = () => origin.isConnected && (doc.activeElement === origin || doc.activeElement === doc.body);
  if (!canFocus()) return;
  const navigation = new AbortController();
  const options = { capture: true, signal: navigation.signal };
  doc.addEventListener("focusin", () => { if (!canFocus()) navigation.abort(); }, options);
  doc.addEventListener("pointerdown", () => navigation.abort(), options);
  doc.addEventListener("keydown", () => navigation.abort(), options);
  window.addEventListener("blur", () => navigation.abort(), { signal: navigation.signal });
  return { navigation, canFocus };
}

export function reviewChangeControl(anchor: unknown) {
  if (Platform.OS !== "web") return;
  const control = (anchor as HTMLElement | null)?.querySelector<HTMLElement>(
    '[data-testid="paseo-bots-review-trigger"] button:not(:disabled), [data-testid="paseo-bots-review-trigger"] [role="button"][tabindex="0"]',
  );
  return control?.getClientRects().length ? control : undefined;
}

export function describeInvalidControl(control: unknown, descriptionId?: string) {
  if (Platform.OS !== "web" || !control) return;
  const node = control as { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
  for (const [attribute, value] of [["aria-describedby", descriptionId], ["aria-invalid", descriptionId && "true"]] as const) {
    if (value) node.setAttribute(attribute, value);
    else node.removeAttribute(attribute);
  }
}

const settingsKey = "@paseo:app-settings";
type WebTypographyStorage = {
  localStorage?: { getItem(key: string): string | null };
};

const nativeTypography = {
  fontFamily: undefined as string | undefined,
  fontSize: 15,
  monoFontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  codeFontSize: 12,
};
const webTypography = {
  fontFamily: "var(--paseo-ui-font, system-ui)",
  fontSize: 14,
  monoFontFamily: "monospace",
  codeFontSize: 12,
};
const typographyListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let savedSettings: string | null = null;
let typography = webTypography;

function fontSize(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function getUiTypography() {
  if (Platform.OS !== "web") return nativeTypography;
  let raw: string | null = null;
  try {
    raw = (globalThis as unknown as WebTypographyStorage).localStorage?.getItem(settingsKey) ?? null;
  } catch { /* Use the host defaults when storage is unavailable. */ }
  if (raw !== savedSettings) {
    savedSettings = raw;
    try {
      const settings = JSON.parse(raw ?? "{}");
      const monoFontFamily = typeof settings?.monoFontFamily === "string" ? settings.monoFontFamily.trim() : "";
      typography = {
        ...webTypography,
        fontSize: fontSize(settings?.uiBaseFontSize, webTypography.fontSize, 10, 21),
        monoFontFamily: monoFontFamily || webTypography.monoFontFamily,
        codeFontSize: fontSize(settings?.codeFontSize, webTypography.codeFontSize, 9, 22),
      };
    } catch {
      typography = webTypography;
    }
  }
  return typography;
}

export function subscribeToUiTypography(listener: () => void) {
  if (Platform.OS !== "web") return () => {};
  typographyListeners.add(listener);
  // Paseo writes settings in this window. The browser's storage event only fires in other windows.
  if (timer === undefined) {
    let previous = getUiTypography();
    timer = setInterval(() => {
      const next = getUiTypography();
      if (next === previous) return;
      previous = next;
      for (const notify of typographyListeners) notify();
    }, 250);
  }
  return () => {
    typographyListeners.delete(listener);
    if (!typographyListeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

type WebElement = {
  parentElement: WebElement | null;
  clientHeight: number;
};

export function observeChatViewport(card: unknown, update: (height: number) => void) {
  if (Platform.OS !== "web") return;
  const browser = globalThis as unknown as {
    getComputedStyle(node: WebElement): { overflowY: string };
    ResizeObserver: new (callback: () => void) => { observe(node: WebElement): void; disconnect(): void };
  };
  const node = card as WebElement | null;
  if (!node) return;
  let viewport = node.parentElement;
  while (viewport && !/^(auto|scroll)$/.test(browser.getComputedStyle(viewport).overflowY)) {
    viewport = viewport.parentElement;
  }
  if (!viewport) return;
  const scrollport = viewport;
  const measure = () => {
    if (scrollport.clientHeight > 0) update(scrollport.clientHeight);
  };
  const observer = new browser.ResizeObserver(measure);
  observer.observe(scrollport);
  measure();
  return () => observer.disconnect();
}

export function reviewFocus(view: unknown) {
  if (Platform.OS !== "web" || !view) return;
  const node = view as {
    ownerDocument: { activeElement: unknown; body: unknown };
    contains(element: unknown): boolean;
    getClientRects(): { length: number };
    focus(options: { preventScroll: boolean }): void;
    scrollIntoView(options: { block: "nearest" }): void;
  };
  const { ownerDocument: doc } = node;
  const focused = node.contains(doc.activeElement);
  return {
    visible: node.getClientRects().length > 0,
    ownsFocus: () => node.contains(doc.activeElement) || (focused && doc.activeElement === doc.body),
    reveal(focus = false) {
      if (focus) node.focus({ preventScroll: true });
      node.scrollIntoView({ block: "nearest" });
    },
  };
}
