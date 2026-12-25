let listener: (() => void) | null = null;

export const transition = {
  setListener(fn: (() => void) | null) {
    listener = fn;
  },
  play() {
    listener?.();
  },
};