import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["backend/public/", "dist/"] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 2025, sourceType: "module", globals: globals.node } },
  { files: ["src/scripts/**"], languageOptions: { globals: globals.browser } },
  {
    files: ["test/browser.mjs", "test/screens.mjs", "tools/pictures.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // The two control-character rules are off because this site strips such characters on purpose.
  {
    rules: {
      "no-control-regex": "off",
      "no-misleading-character-class": "off",
      eqeqeq: "error",
      "no-var": "error",
      "prefer-const": "error",
      "no-unused-vars": ["error", { caughtErrors: "none" }],
    },
  },
];
