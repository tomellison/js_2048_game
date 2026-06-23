module.exports = {
  extends: ['@mate-academy/eslint-config', 'plugin:cypress/recommended'],
  overrides: [
    {
      files: ['tests/**/*.js'],
      env: {
        jest: true,
        node: true,
      },
      rules: {
        // Test files use jest globals and helper variable names (run, before,
        // after, status, top, context, length) that collide with browser
        // globals from the base config; that shadowing is harmless in tests.
        'no-shadow': 'off',
        // The PBT files are not formatted by Prettier (see .prettierignore)
        // and use a multi-line generator/object style the base stylistic rules
        // reject. None of these affect correctness.
        'function-paren-newline': 'off',
        'object-curly-newline': 'off',
        'padding-line-between-statements': 'off',
        'no-unmodified-loop-condition': 'off',
      },
    },
  ],
};
