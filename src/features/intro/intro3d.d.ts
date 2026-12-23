export function playIntro(
  host: HTMLElement,
  theme: { bg: string; metal: string; accent: string },
  options?: {
    onEnd?: () => void;
    /** The lettering is in place (about a second before the end). */
    onSettled?: () => void;
    variant?: "classic" | "storm";
    fast?: boolean;
  },
): () => void;
