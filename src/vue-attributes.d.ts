// attributes Vue's element types don't list yet, which strict templates would refuse: any element's data-*, and the popover API's
import "vue";

declare module "vue" {
  interface HTMLAttributes {
    [attribute: `data-${string}`]: unknown;
    popover?: "" | "auto" | "manual" | "hint";
  }
  interface ButtonHTMLAttributes {
    popovertarget?: string;
    popovertargetaction?: "toggle" | "show" | "hide";
  }
}
