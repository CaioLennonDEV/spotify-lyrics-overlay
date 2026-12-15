const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/**", "dist/**"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { sourceType: "commonjs", ecmaVersion: 2023, globals: { ...globals.node } },
    rules: { "no-unused-vars": ["warn", { argsIgnorePattern: "^_" }] },
  },
  {
    files: ["renderer.js"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["preload.js", "unlock-preload.js"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
];
