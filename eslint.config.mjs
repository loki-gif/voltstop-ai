import ts from "typescript-eslint";
export default [
  { ignores: ["**/dist/**", "**/.expo/**"] },
  ...ts.configs.recommended,
];
