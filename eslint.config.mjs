import ts from "typescript-eslint";
export default [
  { ignores: ["**/dist/**", "**/.expo/**"] },
  ...ts.configs.recommended,
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "no-restricted-properties": [
        "error",
        { property: "innerHTML" },
        { property: "dangerouslySetInnerHTML" },
      ],
    },
  },
];
