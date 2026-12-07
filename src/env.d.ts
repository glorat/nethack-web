declare const __NETHACK_VERSION__: string;
declare const __CORE_COMMIT__: string;
declare const __GUIDEBOOK_CHARACTERS__: [string, string][];

declare module "*.yaml" {
  const data: unknown;
  export default data;
}
