import { build } from 'esbuild';
import { resolve } from 'node:path';
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--output'||!args[1]) throw Error('Usage: node scripts/build-secrets-mcp.mjs --output dist/secrets-mcp.cjs');
await build({entryPoints:[resolve(import.meta.dirname,'../server/secrets-mcp/entry.ts')],outfile:resolve(args[1]),bundle:true,platform:'node',target:'node20',format:'cjs',minify:true,legalComments:'eof'});
