import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "coverage", "typescript/src/generated/api.ts"] },
  {
    files: ["typescript/**/*.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
      parserOptions: {
        projectService: { allowDefaultProject: ["typescript/tests/*.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
);
