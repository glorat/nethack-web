export interface MenuEntry {
  title: string;
  /** The key that does the same, shown to learn. */
  key?: string;
  disabled?: boolean;
  /** A setting that's on, shown with a check. */
  checked?: boolean;
  indent?: boolean;
  run(): void;
}

export interface BarMenu {
  title: string;
  /** null is a separator. */
  entries: (MenuEntry | null)[];
}
