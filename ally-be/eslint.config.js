const {
    defineConfig,
    globalIgnores,
} = require("eslint/config");

const tsParser = require("@typescript-eslint/parser");
const typescriptEslintEslintPlugin = require("@typescript-eslint/eslint-plugin");
const globals = require("globals");
const js = require("@eslint/js");

const {
    FlatCompat,
} = require("@eslint/eslintrc");

const compat = new FlatCompat({
    baseDirectory: __dirname,
    recommendedConfig: js.configs.recommended,
    allConfig: js.configs.all
});

module.exports = defineConfig([{
    languageOptions: {
        parser: tsParser,
        sourceType: "module",

        parserOptions: {
            project: "tsconfig.json",
        },

        globals: {
            ...globals.node,
            ...globals.jest,
        },
    },

    plugins: {
        "@typescript-eslint": typescriptEslintEslintPlugin,
    },

    extends: compat.extends("plugin:@typescript-eslint/recommended", "plugin:prettier/recommended"),

    rules: {
        "@typescript-eslint/interface-name-prefix": "off",
        "@typescript-eslint/explicit-function-return-type": "off",
        "@typescript-eslint/explicit-module-boundary-types": "off",
        "@typescript-eslint/no-explicit-any": "off",
        "@typescript-eslint/no-require-imports": "off",
        "@typescript-eslint/no-empty-object-type": "off",
    },
}, {
    // MESH3-FX A2: only the files `nest build` ships (tsconfig.build.json leaves specs out, and jest
    // resolves `src/` through moduleNameMapper, so a spec may use either form).
    files: ["src/**/*.ts"],
    ignores: ["**/*.spec.ts", "**/*.e2e-spec.ts", "**/test/**"],
    rules: {
        // MESH3-FX A2: `nest build` rewrites only STATIC `src/…` imports to relative paths. A dynamic
        // `import('src/…')` (or `require('src/…')`) is emitted as `require('src/…')` and throws
        // "Cannot find module" under `node dist/main`, while ts-jest and `nest start` resolve it, so
        // every test passes. Import it statically; if that makes a cycle, fix the cycle (see
        // src/llm/router/recipe/recipe.module.ts). A relative dynamic import still works.
        "no-restricted-syntax": ["error", {
            selector: "ImportExpression[source.value=/^src\\//]",
            message: "A dynamic import of a 'src/…' path breaks under node dist/main (nest build does not rewrite it). Import it statically and fix any cycle through the Nest module.",
        }, {
            selector: "CallExpression[callee.name='require'][arguments.0.value=/^src\\//]",
            message: "require('src/…') breaks under node dist/main (nest build does not rewrite it). Import it statically and fix any cycle through the Nest module.",
        }],
    },
}, {
    // One-off scripts sit outside tsconfig's project (its include MUST stay src/), so parse them
    // without type information. No rule configured above needs types, so none is turned off.
    files: ["scripts/**/*.ts"],

    languageOptions: {
        parserOptions: {
            project: null,
        },
    },
}, globalIgnores(["**/.eslintrc.js"])]);
