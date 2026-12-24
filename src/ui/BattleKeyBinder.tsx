import { keymap } from "nsh";

export interface BattleKeyBinderProps {
  /** True while the battle is actively accepting word input. */
  isFighting: () => boolean;
  /** True while the Victory / Defeat result overlay is showing. */
  isEnded: () => boolean;
  onChar: (ch: string) => void;
  onBackspace: () => void;
  onSkillFreeze: () => void;
  onSkillHint: () => void;
  onSkillFireball: () => void;
  onRevealAnswer: () => void;
  onEndConfirm: () => void;
  onEndRetry: () => void;
  onEscape: () => void;
}

function tryBind(
  keystroke: string,
  handler: () => void,
  options: { when?: "always" | "notEditing"; overFocused?: boolean | "pointer"; repeat?: boolean }
) {
  try {
    keymap.bind(keystroke, handler, options);
  } catch (err) {
    console.warn(`Keybind skipped (${keystroke}):`, err);
  }
}

/**
 * Physical keyboard input binder for Boss Dictation Battles.
 * Mounted ONLY while on the battle screen with no modal open so text inputs
 * in Import / Search modals never lose keystrokes.
 */
export function BattleKeyBinder(props: BattleKeyBinderProps) {
  const opts = { when: "notEditing" as const, overFocused: true as const, repeat: false };

  const letters = "abcdefghijklmnopqrstuvwxyz";
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i];
    tryBind(
      ch,
      () => {
        if (props.isEnded() && ch === "r") {
          props.onEndRetry();
          return;
        }
        if (props.isFighting()) {
          props.onChar(ch);
        }
      },
      opts
    );
    tryBind(
      `shift+${ch}`,
      () => {
        if (props.isFighting()) {
          props.onChar(ch.toUpperCase());
        }
      },
      opts
    );
  }

  // Skills on 1 / 2 / 3 (during battle)
  tryBind(
    "1",
    () => {
      if (props.isFighting()) props.onSkillFreeze();
    },
    opts
  );
  tryBind(
    "2",
    () => {
      if (props.isFighting()) props.onSkillHint();
    },
    opts
  );
  tryBind(
    "3",
    () => {
      if (props.isFighting()) props.onSkillFireball();
    },
    opts
  );

  // Space handling (with pointer override so clicked HUD buttons don't swallow Space)
  const handleSpace = () => {
    if (props.isEnded()) {
      props.onEndConfirm();
      return;
    }
    if (props.isFighting()) {
      props.onChar(" ");
    }
  };
  tryBind("space", handleSpace, opts);
  tryBind("space", handleSpace, {
    when: "notEditing",
    overFocused: "pointer",
    repeat: false,
  });

  // Punctuation used in primary-school phrases (e.g. "teacher's desk", "T-shirt", "o'clock")
  tryBind(
    "minus",
    () => {
      if (props.isFighting()) props.onChar("-");
    },
    opts
  );
  tryBind(
    "'",
    () => {
      if (props.isFighting()) props.onChar("'");
    },
    opts
  );
  tryBind(
    ".",
    () => {
      if (props.isFighting()) props.onChar(".");
    },
    opts
  );
  tryBind(
    ",",
    () => {
      if (props.isFighting()) props.onChar(",");
    },
    opts
  );

  tryBind(
    "backspace",
    () => {
      if (props.isFighting()) props.onBackspace();
    },
    opts
  );

  tryBind(
    "tab",
    () => {
      if (props.isFighting()) props.onRevealAnswer();
    },
    opts
  );

  tryBind(
    "enter",
    () => {
      if (props.isEnded()) props.onEndConfirm();
    },
    opts
  );

  tryBind(
    "escape",
    () => {
      props.onEscape();
    },
    opts
  );

  return null;
}
