import { build } from 'esbuild';
await build({ entryPoints: ['tests/ui/explorer-preview.tsx'], outfile: 'evidence/explorer/fixture.js', bundle: true, minify: true, platform: 'browser', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"', '__DEV__': 'false' }, alias: {
  '@getpaseo/plugin/client/react-native': './tests/ui/explorer-plugin.tsx', '@getpaseo/plugin/client/ui': './tests/ui/explorer-plugin.tsx',
  '@getpaseo/plugin/client': './tests/ui/explorer-plugin.tsx', '@getpaseo/plugin/react-native': './tests/ui/explorer-plugin.tsx', '@getpaseo/plugin': './tests/ui/explorer-plugin.tsx', 'react-native': 'react-native-web'
} });
