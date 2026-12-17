const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['supabase/functions/**', 'node_modules/**', '.expo/**', 'dist/**'] },
]);
