import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import { defineConfig, globalIgnores } from "eslint/config";
import hooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const declarations = [
  "const",
  "let",
  "var",
  { selector: "ExportNamedDeclaration:has(> VariableDeclaration)" },
];
const blocks = [
  "if",
  "try",
  "for",
  "while",
  "do",
  "switch",
  "function",
  "class",
  {
    selector:
      ":matches(ExportNamedDeclaration, ExportDefaultDeclaration):has(> :matches(FunctionDeclaration, ClassDeclaration))",
  },
];

export default defineConfig([
  globalIgnores(["**/dist/**", "**/coverage/**"]),
  {
    files: ["services/*/{src,tests}/**/*.ts", "web/**/*.{ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: [
      "services/*/{src,tests}/**/*.ts",
      "web/**/*.{ts,tsx}",
      "infra/**/*.mjs",
      "eslint.config.mjs",
    ],
    plugins: { "@stylistic": stylistic },
    rules: {
      "no-var": "error",
      "prefer-const": "error",
      "no-else-return": "error",
      "@stylistic/padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "import", next: "*" },
        { blankLine: "any", prev: "import", next: "import" },
        { blankLine: "always", prev: "*", next: declarations },
        { blankLine: "always", prev: declarations, next: "*" },
        { blankLine: "any", prev: declarations, next: declarations },
        { blankLine: "always", prev: "*", next: blocks },
        { blankLine: "always", prev: blocks, next: "*" },
        { blankLine: "always", prev: "*", next: "return" },
      ],
      "@stylistic/lines-between-class-members": [
        "error",
        {
          enforce: [
            { blankLine: "always", prev: "*", next: "method" },
            { blankLine: "always", prev: "method", next: "*" },
          ],
        },
        { exceptAfterOverload: true },
      ],
    },
  },
  {
    files: ["web/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
]);
