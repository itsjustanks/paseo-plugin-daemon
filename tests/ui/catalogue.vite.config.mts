import base from './vite.config.mts';
import {fileURLToPath} from 'node:url';
export default {...base,resolve:{alias:[{find:"@superpowers/bots/sidebar-avatar",replacement:fileURLToPath(new URL("../../bots/shared/sidebar-avatar.ts",import.meta.url))},...base.resolve!.alias.map((item:any)=>item.replacement.endsWith('/plugin.tsx')?{...item,replacement:fileURLToPath(new URL('./catalogue-plugin.tsx',import.meta.url))}:item)]},optimizeDeps:{entries:['./catalogue.html']},server:{host:'127.0.0.1',port:43253,strictPort:true}};
