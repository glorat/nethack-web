import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// typescript-eslint runs on TypeScript's JavaScript API, which TypeScript 7 no longer has; TypeScript 6 sits beside it for this
const typescript6 = fileURLToPath(new URL("node_modules/@typescript/typescript6/", import.meta.url));
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier === "typescript" ? `${typescript6}lib/typescript.js` : specifier.startsWith("typescript/") ? `${typescript6}${specifier.slice("typescript/".length).replace(/(?<!\.\w+)$/, ".js")}` : specifier, context),
});

const { default: js } = await import("@eslint/js");
const { default: pluginVue } = await import("eslint-plugin-vue");
const { default: globals } = await import("globals");
const { default: tseslint } = await import("typescript-eslint");

// only rules that catch bugs, for now
export default tseslint.config(
  { ignores: ["nethack/", "dist/", "public/", "functions/"] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  ...pluginVue.configs["flat/essential"],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { project: "tsconfig.lint.json", parser: tseslint.parser, extraFileExtensions: [".vue"] },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
      "no-empty": "off",
      "prefer-const": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "@typescript-eslint/no-redundant-type-constituents": "off",
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/prefer-promise-reject-errors": "off",
      // interfaces here hold plain functions, which don't use this
      "@typescript-eslint/unbound-method": "off",
      "vue/multi-word-component-names": "off",
    },
  },
  // vue-tsc checks names in templates and scripts
  { files: ["**/*.vue"], rules: { "no-undef": "off" } },
  { files: ["**/*.js", "**/*.mjs", "**/*.cjs"], ...tseslint.configs.disableTypeChecked },
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
);
