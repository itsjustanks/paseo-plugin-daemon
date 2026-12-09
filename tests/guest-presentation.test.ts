import {afterEach,expect,it} from "vitest";
import {guestPage} from "../server/guest-page";
let page:Awaited<ReturnType<typeof guestPage>>;
afterEach(async()=>{await page?.close()});
it("keeps guest authentication and native fallback forms in a conversation-first shell",async()=>{
 page=await guestPage("123456",Infinity,async()=>[]);const base='http://localhost:'+page.port;
 const login=await(await fetch(base)).text();expect(login).toContain('Guest PIN');expect(login).toContain('type="password"');
 const res=await fetch(base+'/login',{method:'POST',redirect:'manual',headers:{origin:base,'content-type':'application/x-www-form-urlencoded'},body:'pin=123456'});
 const html=await(await fetch(base,{headers:{cookie:res.headers.get('set-cookie')!.split(';')[0]}})).text();
 expect(html).toContain('<details class="support">');expect(html).toContain('class="composer"');expect(html).toContain('action="/prompt"');expect(html).toContain('<noscript>');expect(html).toContain('action="/presence"');
 expect(html.indexOf('id="timeline"')).toBeLessThan(html.indexOf('class="composer"'));expect(html).not.toContain('timeline.replaceChildren();\n        if (bottom)');
});
