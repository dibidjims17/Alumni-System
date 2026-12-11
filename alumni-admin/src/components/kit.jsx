// Shared admin UI bits: styled icon search box and an unsaved-changes guard.
// All colors read CSS variables set by the theme provider so both light and
// dark modes work without touching every call site.
import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { Search, X, Eye, EyeOff, Check, ChevronDown, ArrowLeft } from "lucide-react";
import { requestDiscardConfirm } from "./discardBus";
import { useMenuAnchor } from "./useMenuAnchor";
// StatCard renders skeleton blocks while loading. Circular with this file
// (Skeleton imports card/cardGrid) but both sides only touch the imports
// inside function bodies, so evaluation order is safe.
import { Skeleton } from "./Skeleton";

// Icon search input with a clear (X) button.
export function SearchBox({ placeholder, value, onChange, onSubmit, onReset }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, border: "1px solid var(--border)", borderRadius: 8, padding: "2px 6px", flex: "1 1 240px", minWidth: "min(280px, 100%)", background: "var(--surface)" }}>
      <Search size={16} color="var(--muted)" />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onSubmit && onSubmit()}
        style={{ border: "none", outline: "none", flex: 1, padding: "8px 4px", fontSize: 14, background: "transparent", color: "var(--text)" }}
      />
      {value && (
        <button
          type="button"
          onClick={onReset}
          style={{ border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", color: "var(--muted)", borderRadius: 6, padding: 3, "--btn-variant": "neutral" }}
          aria-label="Clear search"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

// Password input with an eye toggle. The toggle is centered against the
// input itself: any marginTop/margin on `style` is hoisted to the wrapper
// so the icon never drifts off-center (the classic 3px-low bug).
export function PasswordInput({ value, onChange, autoComplete = "current-password", required = true, placeholder, style, ariaLabel = "Password" }) {
  const [show, setShow] = useState(false);
  const { marginTop, margin, ...inputRest } = style || {};
  return (
    <div style={{ position: "relative", marginTop, margin }}>
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-label={ariaLabel}
        style={{ ...textInput, ...inputRest, paddingRight: 40 }}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        title={show ? "Hide password" : "Show password"}
        aria-label={show ? "Hide password" : "Show password"}
        style={{
          position: "absolute", right: 6, top: "50%",
          transform: "translateY(-50%)",
          border: "none", background: "none", cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "var(--muted)", padding: 4, height: 28, width: 28,
          borderRadius: 6, "--btn-variant": "neutral",
        }}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

// Password strength checklist — mirrors MyApp.Shared.PasswordRules and the
// mobile PasswordChecklist: 8+ chars with upper, lower, digit, special.
export const passwordRules = [
  { key: "length", label: "At least 8 characters", test: (pw) => pw.length >= 8 },
  { key: "upper", label: "One uppercase letter (A–Z)", test: (pw) => /[A-Z]/.test(pw) },
  { key: "lower", label: "One lowercase letter (a–z)", test: (pw) => /[a-z]/.test(pw) },
  { key: "digit", label: "One number (0–9)", test: (pw) => /[0-9]/.test(pw) },
  { key: "special", label: "One special character (!@#$…)", test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

export function passwordMeetsAll(password) {
  const pw = password || "";
  return passwordRules.every((rule) => rule.test(pw));
}

export function PasswordChecklist({ password }) {
  const pw = password || "";
  const untouched = pw.length === 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, margin: "8px 0 12px" }} aria-label="Password requirements">
      {passwordRules.map((rule) => {
        const met = rule.test(pw);
        const color = met ? "var(--success)" : untouched ? "var(--muted)" : "var(--danger)";
        const Icon = met ? Check : X;
        return (
          <div key={rule.key} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, color }}>
            <Icon size={14} />
            {rule.label}
          </div>
        );
      })}
    </div>
  );
}

// 6-box verification code input (mirrors mobile's ResetPasswordScreen,
// plus filled-state highlight and flexible widths). Handles typing,
// backspace navigation, and pasting a full code into any box.
export function CodeInput({ length = 6, value = "", onChange, ariaLabel = "Verification code" }) {
  const refs = useRef([]);

  const digits = Array.from({ length }, (_, i) => value[i] || "");

  function emit(next) {
    onChange(next.join("").slice(0, length));
  }

  function handleChange(index, text) {
    const cleaned = text.replace(/[^0-9]/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      emit(next);
      return;
    }
    const next = [...digits];
    const chars = cleaned.slice(0, length - index).split("");
    chars.forEach((ch, i) => {
      next[index + i] = ch;
    });
    emit(next);
    const lastFilled = Math.min(index + chars.length, length - 1);
    // Focus next empty box, or stay on the last one when complete.
    const nextEmpty = next.findIndex((d, i) => i > index && !d);
    refs.current[nextEmpty === -1 ? lastFilled : nextEmpty]?.focus();
  }

  function handleKeyDown(index, e) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = "";
      emit(next);
      refs.current[index - 1]?.focus();
    }
  }

  // Pasting anywhere fills forward from that box.
  function handlePaste(index, e) {
    const text = (e.clipboardData?.getData("text") || "").replace(/[^0-9]/g, "");
    if (text.length > 1) {
      e.preventDefault();
      handleChange(index, text);
    }
  }

  return (
    <div style={{ display: "flex", gap: 8 }} role="group" aria-label={ariaLabel}>
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={digit}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={length}
          aria-label={`${ariaLabel} digit ${i + 1}`}
          style={{
            flex: 1,
            minWidth: 0,
            maxWidth: 56,
            height: 52,
            textAlign: "center",
            fontSize: 20,
            fontWeight: 700,
            color: "var(--text)",
            background: digit ? "var(--surface)" : "var(--surface-alt)",
            border: digit ? "2px solid var(--primary)" : "1px solid var(--border)",
            borderRadius: 10,
            outline: "none",
            padding: 0,
          }}
        />
      ))}
    </div>
  );
}

// Promise-style dirty guard for forms (works whether dirty or not).
// Usage: const { withGuard, setDirty } = useDirtyGuard();
export function useDirtyGuard() {
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    const handler = (e) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  // Runs `action` only after confirming if there are unsaved changes. Pages
  // that support drafts may provide an async onSaveDraft callback; the global
  // prompt then offers it as a third choice.
  const withGuard = (action, { onSaveDraft } = {}) => {
    if (dirtyRef.current) {
      requestDiscardConfirm(() => {
        setDirty(false);
        action();
      }, onSaveDraft
        ? async () => {
            const saved = await onSaveDraft();
            if (saved !== false) setDirty(false);
            return saved;
          }
        : null);
      return;
    }
    setDirty(false);
    action();
  };

  return { dirty, setDirty, withGuard };
}

// Page container: centers content and caps line length on wide screens so
// cards don't hug the left edge with dead space on the right.
export const pageWrap = {
  width: "100%",
  maxWidth: 1280,
  margin: "0 auto",
  minWidth: 0,
};

export const pageHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12,
};

// Card grid used by list pages in place of plain tables.
// - auto-fit (not auto-fill) collapses empty tracks so the last row doesn't
//   leave ghost columns that push real cards to the left.
// - stretch gives every card in a row equal height; cards pin their footer
//   with margin-top:auto so actions line up across siblings.
export const cardGrid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
  gap: 20,
  marginTop: 16,
  width: "100%",
  maxWidth: 1280,
  marginLeft: "auto",
  marginRight: "auto",
  alignItems: "stretch",
  justifyContent: "center",
};

export const card = {
  // Positioned so useMenuAnchor's owner-walk stops HERE for any menu inside
  // the card: the flip then measures room against this card's own bottom
  // (keeping the menu off neighbouring cards) and the z-index lift raises
  // this card while its menu is open. Without it the walk reaches <body>,
  // whose rect spans the whole document, and both behaviours silently no-op.
  position: "relative",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-lg)", // portal card radius (13–14)
  padding: "16px 18px",
  background: "var(--surface)",
  display: "flex",
  flexDirection: "column",
  gap: 12,
  minWidth: 0,
  height: "100%",
  boxShadow: "var(--shadow-md)",
};

// Structured variant: padding moves into head/body/footer so dividers can
// bleed edge-to-edge. Use as <div style={{ ...card, ...cardFlush }}>
export const cardFlush = {
  padding: 0,
  gap: 0,
  overflow: "hidden",
};

// Card sections — use these so every list card shares the same rhythm:
// head (title/meta) / divider / body (controls) / footer (actions).
export const cardHead = {
  display: "flex",
  gap: 12,
  alignItems: "flex-start",
  padding: "16px 18px 14px",
  minWidth: 0,
};

export const cardBody = {
  padding: "14px 18px",
  display: "flex",
  flexDirection: "column",
  gap: 12,
  flex: 1,
  minWidth: 0,
};

export const cardFooter = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: 8,
  padding: "12px 18px 16px",
  borderTop: "1px solid var(--border)",
  marginTop: "auto",
};

export const cardDivider = {
  borderTop: "1px solid var(--border)",
  margin: 0,
};

export const cardTitle = {
  fontSize: 15,
  fontWeight: 650,
  margin: 0,
  color: "var(--text)",
  lineHeight: 1.35,
  overflowWrap: "break-word",
  wordBreak: "break-word",
};

export const cardMeta = {
  fontSize: 12.5,
  lineHeight: 1.45,
  color: "var(--muted)",
  margin: 0,
};

export const fieldLabel = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 0.6,
  textTransform: "uppercase",
  color: "var(--muted)",
  marginBottom: 6,
};

export const pill = {
  flexShrink: 0,
  fontSize: 12,
  fontWeight: 650,
  lineHeight: 1,
  padding: "6px 11px",
  borderRadius: "var(--radius-pill)",
  whiteSpace: "nowrap",
};

// Status pill presets — the single source of truth for every status color
// in the app. Tones resolve through theme vars, so dark mode just works.
// Usage: <span style={{ ...pill, ...statusTone("warning") }}>Pending</span>
export const statusTones = {
  success: { background: "var(--success-tint)", color: "var(--success)" },
  warning: { background: "var(--warning-tint)", color: "var(--warning)" },
  danger: { background: "var(--danger-tint)", color: "var(--danger)" },
  info: { background: "var(--info-tint)", color: "var(--info)" },
  violet: { background: "var(--violet-tint)", color: "var(--violet)" },
  muted: { background: "var(--surface-alt)", color: "var(--muted)" },
};

export function statusTone(tone) {
  return statusTones[tone] || statusTones.muted;
}

// Themed status dropdown. A native <select> can't be styled — the OS paints
// its popup, which breaks dark mode (system highlight + our text colors).
// Same pattern as KebabMenu: button trigger + themed menu, outside-click and
// Escape close it, real menu/menuitem ARIA roles.
const TONE_BORDER = {
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  info: "var(--info)",
  violet: "var(--violet)",
  muted: "var(--border)",
};

export function ToneSelect({ value, options, onChange, tone = "muted", label, align = "right", minWidth = 118 }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  // Same flip + z-index lift as KebabMenu (shared hook): this dropdown sits
  // in card headers and filter rows, so it had the identical spill problem.
  const flipped = useMenuAnchor({ open, rootRef, menuRef });

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const toneStyles = statusTone(tone);
  // `border` must be the whole shorthand (see btnPrimary note): React drops
  // a longhand borderColor whenever a conflicting `border` shorthand exists.
  const triggerToneBorder = `1px solid ${TONE_BORDER[tone] || "var(--border)"}`;

  return (
    <div ref={rootRef} style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className="tone-select-trigger"
        onClick={() => setOpen((current) => !current)}
        style={{
          ...btn,
          ...toneStyles,
          border: triggerToneBorder,
          fontWeight: 650,
          minWidth,
          justifyContent: "space-between",
          gap: 8,
          // Opt out of the neutral hover wash — this trigger is tone-tinted.
          "--btn-variant": undefined,
        }}
      >
        {value}
        <ChevronDown
          size={14}
          style={{
            flexShrink: 0,
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 120ms ease",
          }}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          style={{
            position: "absolute",
            [align]: 0,
            ...(flipped
              ? { bottom: "calc(100% + 6px)" }
              : { top: "calc(100% + 6px)" }),
            zIndex: 40,
            minWidth: "100%",
            width: "max-content",
            padding: 6,
            border: "1px solid var(--border)",
            borderRadius: "var(--radius-md)",
            background: "var(--surface)",
            boxShadow: "var(--shadow-md)",
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {options.map((option) => {
            const selected = option === value;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className="kebab-menu-item"
                style={{
                  ...btn,
                  width: "100%",
                  justifyContent: "flex-start",
                  border: "none",
                  boxShadow: "none",
                  gap: 6,
                  ...(selected ? toneStyles : null),
                }}
                onClick={() => {
                  setOpen(false);
                  if (option !== value) onChange(option);
                }}
              >
                <Check
                  size={14}
                  style={{ visibility: selected ? "visible" : "hidden", flexShrink: 0 }}
                />
                {option}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Friendly empty state for lists, table bodies, and search no-hits.
// Usage: {items.length === 0 && <EmptyState icon={Users} title="No students" hint="Try a different search." />}
export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div style={{ textAlign: "center", padding: "40px 20px", color: "var(--muted)" }}>
      {Icon && (
        <div style={{ ...iconTile, width: 48, height: 48, borderRadius: 14, margin: "0 auto 12px" }}>
          <Icon size={22} color="var(--muted)" />
        </div>
      )}
      <div style={{ fontSize: 15, fontWeight: 650, color: "var(--text)", marginBottom: 4 }}>{title}</div>
      {hint && <div style={{ fontSize: 13 }}>{hint}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

// ── Hideable help text ────────────────────────────────────────
// Page-level description paragraphs that admins can dismiss for
// good. The choice is stored in localStorage per id, so the text
// stays hidden across reloads; a tiny "Show help" link takes its
// place so the note can always be brought back.
const helpHiddenKey = (id) => `admin-help-hidden:${id}`;

const helpHideBtn = {
  border: "none",
  background: "transparent",
  color: "var(--muted)",
  cursor: "pointer",
  padding: "1px 4px",
  marginTop: 2,
  borderRadius: 6,
  display: "flex",
  alignItems: "center",
  flexShrink: 0,
};

const helpShowLink = {
  border: "none",
  background: "transparent",
  color: "var(--muted)",
  cursor: "pointer",
  padding: 0,
  fontSize: 12.5,
  fontFamily: "inherit",
  textDecoration: "underline",
  textUnderlineOffset: 3,
  textAlign: "left",
};

export function HelpText({ id, children, style }) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(helpHiddenKey(id)) === "1";
    } catch {
      return false;
    }
  });

  function setHide(next) {
    setHidden(next);
    try {
      if (next) localStorage.setItem(helpHiddenKey(id), "1");
      else localStorage.removeItem(helpHiddenKey(id));
    } catch {
      // localStorage unavailable (private mode) — hide for this visit only.
    }
  }

  if (hidden) {
    return (
      <button type="button" onClick={() => setHide(false)} style={helpShowLink} title="Show help text again">
        Show help
      </button>
    );
  }

  return (
    <span style={{ display: "flex", alignItems: "flex-start", gap: 6, maxWidth: 600, ...style }}>
      <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5, lineHeight: 1.5 }}>
        {children}
      </p>
      <button
        type="button"
        onClick={() => setHide(true)}
        style={helpHideBtn}
        title="Hide this help text"
        aria-label="Hide help"
      >
        <X size={13} />
      </button>
    </span>
  );
}

// Section heading inside cards and page bodies — one rhythm everywhere.
// Portal kicker: signature gold left bar + caps label (same as mobile).
export function SectionTitle({ children, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
      <h3 style={{
        margin: 0, fontSize: 12.5, fontWeight: 800, textTransform: "uppercase",
        letterSpacing: 0.9, color: "var(--text)",
        paddingLeft: 9, borderLeft: "3px solid var(--gold)",
      }}>
        {children}
      </h3>
      {action}
    </div>
  );
}

export const iconTile = {
  width: 36,
  height: 36,
  borderRadius: 10,
  background: "var(--surface-alt)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

export const actionsRow = {
  display: "flex",
  gap: 8,
  marginTop: "auto",
  paddingTop: 12,
  alignItems: "center",
  justifyContent: "flex-end",
  flexWrap: "wrap",
};

// Page top bars — single-row toolbar: filters/search left, actions right
// on one baseline. Wraps gracefully on narrow screens. Vertical rhythm
// comes from the grid below (cardGrid already carries marginTop).
export const toolbar = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
};

export const toolbarFilters = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  flex: 1,
  minWidth: 240,
};

export const toolbarActions = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  flexWrap: "wrap",
  marginLeft: "auto",
};

export const filterRow = {
  margin: "16px 0",
  display: "flex",
  gap: 12,
  flexWrap: "wrap",
  alignItems: "center",
};

// iconButton factory — usable BOTH ways:
//   const EditBtn = iconButton("Edit", Pencil); <EditBtn onClick={fn} />
//   or inline: iconButton("Edit", Pencil)(fn)
export function iconButton(label, Icon) {
  return (first, second) => {
    const isProps = first && typeof first === "object" && !Array.isArray(first);
    const onClick = isProps ? first.onClick : first;
    const style = isProps ? first.style : second;
    return (
      <button
        type="button"
        onClick={onClick}
        title={label}
        aria-label={label}
        style={{
          ...btn,
          padding: "0 10px",
          ...style,
        }}
      >
        <Icon size={15} />
        {label}
      </button>
    );
  };
}

// Open-modal stack: Escape must only ever reach the top-most shell so a
// confirm raised above an edit dialog doesn't close both at once.
const openModals = [];

// Clean modal shell: overlay + titled panel. Caller supplies the body.
// Escape closes it through the exact same onClose the backdrop uses, so any
// guard the caller put on onClose (e.g. ignore close while saving) applies.
export function ModalShell({ title, onClose, width = 500, zIndex = 1000, children }) {
  const overlayRef = useRef(null);

  useEffect(() => {
    const el = overlayRef.current;
    openModals.push(el);
    return () => {
      const i = openModals.indexOf(el);
      if (i >= 0) openModals.splice(i, 1);
    };
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key !== "Escape") return;
      if (openModals[openModals.length - 1] !== overlayRef.current) return;
      onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      ref={overlayRef}
      style={{
        position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
        background: "var(--overlay)", display: "flex",
        alignItems: "center", justifyContent: "center", zIndex,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--surface)", padding: 22, borderRadius: 10,
          maxWidth: width, width: "92%", maxHeight: "88vh", overflowY: "auto",
          color: "var(--text)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17, color: "var(--text)" }}>{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: "none", background: "none", cursor: "pointer", fontSize: 16, color: "var(--muted)", padding: "2px 7px", borderRadius: 6, "--btn-variant": "neutral" }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Form field: label + control, consistent spacing.
export function Field({ label, hint, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4, color: "var(--text)" }}>
        {label}
      </label>
      {children}
      {hint && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

export const textInput = {
  width: "100%",
  padding: "9px 10px",
  border: "1px solid var(--border)",
  borderRadius: 8,
  fontSize: 14,
  boxSizing: "border-box",
  background: "var(--surface-alt)",
  color: "var(--text)",
};

export const selectStyle = { ...textInput };

// Consistent controls & buttons (mirrors the bordered look of Documents'
// search box and the Manage Admins / Trash icon buttons).
export const control = {
  padding: "8px 10px",
  border: "1px solid var(--border)",
  borderRadius: 8,
  background: "var(--surface-alt)",
  color: "var(--text)",
  fontSize: 14,
  width: "100%",
};

// Shared button base. Layout lives here; colour + hover/active/focus
// feedback lives in index.css keyed off the `--btn-variant` marker —
// inline styles can't express :hover, so CSS hooks onto that custom
// property instead (every call site inherits the states for free).
export const btn = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  minHeight: 34,
  padding: "0 13px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--surface)",
  color: "var(--text)",
  cursor: "pointer",
  fontSize: 13,
  fontWeight: 500,
  lineHeight: 1.15,
  whiteSpace: "nowrap",
  "--btn-variant": "neutral",
};

// NOTE: `border` must be written as a whole shorthand here. These spread
// `btn` (which sets `border`), and React drops a longhand `borderColor`
// whenever a conflicting shorthand is present — so setting borderColor
// alone silently left primary/danger buttons with the neutral grey edge.
export const btnPrimary = {
  ...btn,
  background: "var(--primary)",
  border: "1px solid var(--primary)",
  color: "var(--on-primary)",
  fontWeight: 600,
  "--btn-variant": "primary",
};

export const btnDanger = {
  ...btn,
  color: "var(--danger)",
  border: "1px solid var(--danger)",
  background: "transparent",
  fontWeight: 600,
  "--btn-variant": "danger",
};

// Shared back button for every detail page (job applicants, news detail,
// student documents) so the way back always looks and spaces the same.
// marginBottom is owned here so pages don't each roll their own gap.
export function BackLink({ to, children }) {
  return (
    <Link to={to} style={{ ...btn, textDecoration: "none", marginBottom: 14 }}>
      <ArrowLeft size={15} />
      {children}
    </Link>
  );
}

// ------------------------------------------------------------------
// Compact stat tile for single-row layouts - smaller, action-first
// ------------------------------------------------------------------
export function CompactStat({ label, value, Icon, accent, loading }) {
  if (loading) {
    return (
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          padding: "12px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          minWidth: 160,
          flex: "1 1 160px",
        }}
      >
        <div style={{ width: 36, height: 36, borderRadius: 8, background: "var(--tile-bg)" }} />
        <div style={{ flex: 1 }}>
          <div style={{ height: 10, width: 60, background: "var(--tile-bg)", borderRadius: 4, marginBottom: 6 }} />
          <div style={{ height: 16, width: 40, background: "var(--tile-bg)", borderRadius: 4 }} />
        </div>
      </div>
    );
  }
  return (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: "12px 16px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        minWidth: 160,
        flex: "1 1 160px",
        boxShadow: "var(--stat-shadow)",
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 8,
          background: accent || "var(--tile-bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon size={18} color="var(--text)" />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.3 }}>
          {label}
        </div>
        <div style={{ fontSize: 22, fontWeight: 700, color: "var(--text)", lineHeight: 1.2 }}>
          {value}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// Dashboard-style stat tile (extracted from Dashboard.jsx for reuse on
// the Tracer Study screen). Signature gold left edge = portal pattern.
// ------------------------------------------------------------------
export function StatCard({ label, value, sub, Icon, accent, tint, loading }) {
  return (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: 14,
        padding: "18px",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 10,
        boxShadow: "var(--stat-shadow)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Signature gold left edge (portal stat-tile pattern) */}
      <div style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: 4, background: "var(--gold)" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            background: tint,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon && <Icon size={18} color={accent} />}
        </div>
        <div
          title={label}
          style={{
            fontSize: 11.5,
            fontWeight: 750,
            letterSpacing: 0.5,
            textTransform: "uppercase",
            color: "var(--muted)",
            // Wrap instead of truncating: at 6 columns wide the labels
            // ("Verified Careers", "Awaiting Review") get cut off in landscape.
            lineHeight: 1.25,
            minWidth: 0,
          }}
        >
          {label}
        </div>
      </div>
      {loading ? <Skeleton width={72} height={30} /> : (
        <div style={{ fontSize: 30, fontWeight: 780, lineHeight: 1, letterSpacing: -0.5 }}>{value}</div>
      )}
      <div
        title={typeof sub === "string" ? sub : undefined}
        style={{
          fontSize: 12.5,
          color: "var(--muted)",
          lineHeight: 1.4,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {loading ? <Skeleton width="70%" height={12} /> : sub}
      </div>
    </div>
  );
}

// Thin progress bar for distribution rows (also extracted from Dashboard).
export function Bar({ pct, color }) {
  return (
    <div style={{ height: 7, borderRadius: 999, background: "var(--surface-alt)", overflow: "hidden", width: "100%" }}>
      <div
        style={{
          width: `${Math.max(0, Math.min(100, pct))}%`,
          height: "100%",
          borderRadius: 999,
          background: color,
          transition: "width 400ms ease",
        }}
      />
    </div>
  );
}
