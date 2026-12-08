import { useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { ModalDismiss, type Theme } from "./ui";

const edge = 8;
const gap = 4;

function place(anchor: { x: number; y: number; width: number; height: number },
  viewportWidth: number, viewportHeight: number, desiredHeight: number) {
  const below = viewportHeight - anchor.y - anchor.height - gap - edge;
  const above = anchor.y - gap - edge;
  const flip = below < desiredHeight && above > below;
  const height = Math.max(0, Math.min(desiredHeight, flip ? above : below));
  const width = Math.min(anchor.width, viewportWidth - edge * 2);
  return {
    width, height,
    left: Math.max(edge, Math.min(anchor.x, viewportWidth - width - edge)),
    top: flip ? anchor.y - gap - height : anchor.y + anchor.height + gap,
  };
}

type PopupProps = {
  anchor: RefObject<View | null>;
  id: string;
  label: string;
  theme: Theme;
  desiredHeight: number;
  onClose(): void;
  children: ReactNode;
};

export function SelectPopup(props: PopupProps) {
  return Platform.OS === "web" ? <WebPopup {...props} /> : <NativePopup {...props} />;
}

function WebPopup({ anchor, id, label, theme, desiredHeight, onClose, children }: PopupProps) {
  const popup = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const modalDismiss = useContext(ModalDismiss);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);

  useLayoutEffect(() => {
    if (!anchor.current || !popup.current) return;
    const trigger = anchor.current as unknown as HTMLElement;
    const panel = popup.current;
    const doc = panel.ownerDocument;
    const win = doc.defaultView!;
    function reposition() {
      const position = place(trigger.getBoundingClientRect(), doc.documentElement.clientWidth, win.innerHeight, desiredHeight);
      Object.assign(panel.style, {
        left: position.left + "px", top: position.top + "px", width: position.width + "px", maxHeight: position.height + "px",
      });
    }
    reposition();
    panel.showPopover();
    const options = () => Array.from(panel.querySelectorAll<HTMLElement>('[role="option"]'));
    function focusOption(option?: HTMLElement) {
      if (!option) return;
      option.focus({ preventScroll: true });
      const rect = option.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      if (rect.bottom > bounds.bottom) panel.scrollTop += rect.bottom - bounds.bottom;
      else if (rect.top < bounds.top) panel.scrollTop -= bounds.top - rect.top;
    }
    focusOption(options().find((option) => option.getAttribute("aria-selected") === "true") ?? options()[0]);

    function dismiss(event: Event) {
      const target = event.target as Node;
      if (!panel.contains(target) && !trigger.contains(target)) close.current();
    }
    function followScroll(event: Event) {
      if (!panel.contains(event.target as Node)) reposition();
    }
    function dismissAndRestoreFocus() {
      close.current();
      trigger.focus({ preventScroll: true });
    }
    // The host processes Escape first in a settings modal.
    if (modalDismiss) modalDismiss.current = dismissAndRestoreFocus;
    function keyboard(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        dismissAndRestoreFocus();
        return;
      }
      if (!panel.contains(doc.activeElement)) return;
      const items = options();
      const index = items.indexOf(doc.activeElement as HTMLElement);
      if (event.key === " " && index >= 0) {
        event.preventDefault();
        if (!event.repeat) items[index].click();
        return;
      }
      const next = event.key === "ArrowDown" ? Math.min(index + 1, items.length - 1)
        : event.key === "ArrowUp" ? Math.max(index - 1, 0)
        : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault();
      focusOption(items[next]);
    }
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) close.current();
    });
    visibility.observe(trigger);
    doc.addEventListener("pointerdown", dismiss, true);
    doc.addEventListener("focusin", dismiss);
    win.addEventListener("scroll", followScroll, true);
    win.addEventListener("resize", reposition);
    win.addEventListener("keydown", keyboard, true);
    return () => {
      if (modalDismiss?.current === dismissAndRestoreFocus) modalDismiss.current = null;
      doc.removeEventListener("pointerdown", dismiss, true);
      doc.removeEventListener("focusin", dismiss);
      visibility.disconnect();
      win.removeEventListener("scroll", followScroll, true);
      win.removeEventListener("resize", reposition);
      win.removeEventListener("keydown", keyboard, true);
      panel.hidePopover();
    };
  }, [anchor, desiredHeight, modalDismiss]);

  return <div ref={popup} id={id} popover="manual" role="listbox" aria-label={label} style={{
    position: "fixed", inset: "auto", margin: 0, padding: 0, boxSizing: "border-box", overflowY: "auto",
    overscrollBehavior: "contain", border: `1px solid ${theme.colors.border}`, borderRadius: 6, backgroundColor: theme.colors.surface0,
  }}>{children}</div>;
}

function NativePopup({ anchor, label, theme, desiredHeight, onClose, children }: PopupProps) {
  const viewport = useWindowDimensions();
  const [position, setPosition] = useState<ReturnType<typeof place>>();
  useLayoutEffect(() => {
    let active = true;
    anchor.current?.measureInWindow((x, y, width, height) => {
      if (active) setPosition(place({ x, y, width, height }, viewport.width, viewport.height, desiredHeight));
    });
    return () => { active = false; };
  }, [anchor, viewport.width, viewport.height, desiredHeight]);
  return position && <Modal transparent onRequestClose={onClose}>
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View accessibilityLabel={label} accessibilityRole="list" style={{ position: "absolute", ...position,
        borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6, backgroundColor: theme.colors.surface0, overflow: "hidden" }}>
        {children}
      </View>
    </View>
  </Modal>;
}
