// any element may carry data-* attributes, which Vue's element types don't list and strict templates would refuse
import "vue";

declare module "vue" {
  interface HTMLAttributes {
    [attribute: `data-${string}`]: unknown;
  }
}
