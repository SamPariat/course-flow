import js from "@eslint/js";
import queryPlugin from "@tanstack/eslint-plugin-query";
import routerPlugin from "@tanstack/eslint-plugin-router";
import i18nextPlugin from "eslint-plugin-i18next";
import importX from "eslint-plugin-import-x";
import jsdoc from "eslint-plugin-jsdoc";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactPlugin from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

/** Packages the pure layers must never import (the dependency rule). */
const FRAMEWORK_PATTERNS = [
  {
    regex: "^[^.]",
    message:
      "domain and application import only their own layers; no packages (React, fetch wrappers, i18next, ...).",
  },
];

export default defineConfig(
  { ignores: ["dist/**", "node_modules/**", "screenshots/**", "**/api-types.d.ts"] },

  // ---- TypeScript source: the strict set -----------------------------------
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      reactPlugin.configs.flat.recommended,
      reactPlugin.configs.flat["jsx-runtime"],
      reactHooks.configs.flat["recommended-latest"],
      jsxA11y.flatConfigs.strict,
      ...queryPlugin.configs["flat/recommended"],
      ...routerPlugin.configs["flat/recommended"],
      importX.flatConfigs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.node.json", "./tsconfig.e2e.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      "import-x/resolver": { node: { extensions: [".ts", ".tsx", ".js", ".json"] } },
      react: { version: "19" },
    },
    plugins: {
      jsdoc,
      "simple-import-sort": simpleImportSort,
    },
    rules: {
      // No any, no casts, no non-null assertions.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-empty-object-type": "error",
      "@typescript-eslint/no-unsafe-function-type": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],

      // Every function and parameter is typed.
      "@typescript-eslint/explicit-function-return-type": [
        "error",
        {
          allowExpressions: false,
          allowTypedFunctionExpressions: false,
          allowHigherOrderFunctions: false,
          allowDirectConstAssertionInArrowFunctions: false,
        },
      ],
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/typedef": [
        "error",
        { parameter: true, arrowParameter: true, propertyDeclaration: true },
      ],

      // Naming: T for types, I for interfaces, no enums.
      "@typescript-eslint/naming-convention": [
        "error",
        { selector: "typeAlias", format: null, custom: { regex: "^T[A-Z]", match: true } },
        {
          // Names owned by the libraries we extend through module augmentation.
          selector: "interface",
          format: null,
          custom: { regex: "^I[A-Z]", match: true },
          filter: { regex: "^(Register|StaticDataRouteOption|CustomTypeOptions)$", match: false },
        },
        { selector: "class", format: ["PascalCase"] },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSEnumDeclaration",
          message: "Use an `as const` object and a T... union instead of an enum.",
        },
        {
          selector: "TSTypeLiteral:not(TSTypeAliasDeclaration > TSTypeLiteral)",
          message: "Give every object shape a name: a T... alias or an I... interface.",
        },
      ],

      // Documented code: TSDoc on every export, types stay in TypeScript.
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ClassDeclaration: true,
            ArrowFunctionExpression: true,
            FunctionExpression: true,
          },
          contexts: ["TSInterfaceDeclaration", "TSTypeAliasDeclaration"],
        },
      ],
      "jsdoc/require-description": "error",
      "jsdoc/require-param": ["error", { checkDestructured: false }],
      "jsdoc/require-param-description": "error",
      "jsdoc/require-returns": "error",
      "jsdoc/require-returns-description": "error",
      "jsdoc/check-param-names": ["error", { checkDestructured: false }],
      "jsdoc/no-types": "error",

      // Imports: sorted, no cycles, no duplicates, only declared packages.
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",
      "import-x/no-cycle": "error",
      "import-x/no-duplicates": "error",
      "import-x/no-extraneous-dependencies": [
        "error",
        {
          devDependencies: [
            "**/*.test.ts",
            "**/*.test.tsx",
            "src/test/**",
            "e2e/**",
            "playwright.config.ts",
            "vite.config.ts",
          ],
        },
      ],
      "import-x/no-unresolved": "error",

      // Hexagonal dependency rule between the layers.
      "import-x/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: "./src/domain",
              from: ["./src/application", "./src/adapters", "./src/main.tsx"],
              message: "domain imports nothing but the standard library.",
            },
            {
              target: "./src/application",
              from: ["./src/adapters", "./src/main.tsx"],
              message: "application imports domain and its own ports only.",
            },
            {
              target: "./src/adapters/outbound",
              from: ["./src/adapters/inbound", "./src/main.tsx"],
              message: "outbound adapters implement ports; they never reach the UI.",
            },
            {
              target: "./src/adapters/inbound",
              from: ["./src/adapters/outbound", "./src/main.tsx"],
              message: "the UI gets use cases through the Container; only main.tsx wires adapters.",
            },
          ],
        },
      ],

      // Components are typed with I...Props and a JSX.Element return.
      "react/prop-types": "off",
      "react/function-component-definition": [
        "error",
        { namedComponents: "function-declaration", unnamedComponents: "arrow-function" },
      ],
    },
  },

  // ---- domain and application: standard library and own layers only --------
  {
    files: ["src/domain/**/*.ts", "src/application/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: FRAMEWORK_PATTERNS }],
    },
  },

  // ---- UI text must come from the translation files ------------------------
  {
    files: ["src/adapters/inbound/**/*.tsx"],
    ignores: ["**/*.test.tsx"],
    extends: [i18nextPlugin.configs["flat/recommended"]],
    rules: {
      "i18next/no-literal-string": ["error", { mode: "jsx-text-only" }],
    },
  },

  // ---- tests: documentation and literal-string rules do not apply ----------
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "src/test/**", "e2e/**"],
    rules: {
      "jsdoc/require-jsdoc": "off",
      "jsdoc/require-description": "off",
      "jsdoc/require-param": "off",
      "jsdoc/require-returns": "off",
    },
  },

  // ---- plain JavaScript tooling (screenshots script, this file) ------------
  {
    files: ["**/*.js", "**/*.mjs"],
    extends: [js.configs.recommended, tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        Buffer: "readonly",
        URL: "readonly",
        document: "readonly",
        window: "readonly",
        setTimeout: "readonly",
        fetch: "readonly",
      },
    },
  },
);
