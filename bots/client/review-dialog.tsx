import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { Platform, View } from "react-native";
import { readableMuted } from "./colors";
import { ModalText, useUiMetrics, type Theme } from "./ui";

export function ReviewDialog({ open, title, owner, closeLabel, theme, onClose, children }: {
  open: boolean; title: string; owner: string; closeLabel: string; theme: Theme;
  onClose(): void; children: ReactNode;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { inset, target } = useUiMetrics();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    node.showModal();
    close.current?.focus();
    return () => { node.close(); };
  }, [open]);

  if (Platform.OS !== "web") return <Modal open={open} title={title} onOpenChange={(next) => { if (!next) onClose(); }}>
    <Modal.Content>
      <ModalText theme={theme}>{owner}</ModalText>
      {children}
    </Modal.Content>
  </Modal>;

  if (!open) return null;
  const { accent, foreground, foregroundMuted, surface0, surface2 } = theme.colors;
  return <dialog ref={dialog} aria-labelledby={titleId} aria-modal="true" data-testid="paseo-bots-review-dialog"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
    }}
    onKeyDown={(event) => {
      if (event.key !== "Tab") return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]'))
        .filter((control) => control.tabIndex >= 0 && !control.matches(':disabled, [aria-disabled="true"]') && control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey ? event.target !== first : event.target !== last) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }}
    style={{ width: "min(520px, calc(100% - 32px))", maxHeight: "85%", boxSizing: "border-box",
      border: `1px solid ${surface2}`, borderRadius: 12, padding: inset, backgroundColor: surface0, overflowWrap: "anywhere" }}>
    <style>{'[data-testid="paseo-bots-review-dialog"]::backdrop { background: rgba(0,0,0,.55); }'}</style>
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 16 }}>
      <div id={titleId} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <ModalText theme={theme} strong>{title}</ModalText>
        <ModalText theme={theme} size="caption" color={readableMuted(foregroundMuted, foreground, surface0)}>{owner}</ModalText>
      </div>
      <button ref={close} type="button" aria-label={closeLabel} onClick={onClose}
        style={{ flexShrink: 0, display: "grid", placeItems: "center", width: target, height: target, padding: 0,
          border: 0, borderRadius: 8, background: "transparent", cursor: "pointer", outlineColor: accent }}>
        <Icon name="X" color={foreground} size={18} />
      </button>
    </div>
    <View style={{ gap: 12 }}>{children}</View>
  </dialog>;
}
