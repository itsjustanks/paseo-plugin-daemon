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
it("explains the shared agent and offers a draft-preserving return from view-only chats",async()=>{
 page=await guestPage("123456",Infinity,async()=>[],undefined,async()=>"sent");const base='http://localhost:'+page.port;
 const login=await(await fetch(base)).text();expect(login).toContain('Open conversation');expect(login).toContain('your host’s agent');
 const res=await fetch(base+'/login',{method:'POST',redirect:'manual',headers:{origin:base,'content-type':'application/x-www-form-urlencoded'},body:'pin=123456'});
 const html=await(await fetch(base,{headers:{cookie:res.headers.get('set-cookie')!.split(';')[0]}})).text();
 expect(html).toContain('name="messageId"');expect(html).toContain('Reply to the shared agent');expect(html).toContain('aria-describedby="composer-hint"');
 expect(html).toContain('View-only conversation');expect(html).toContain('id="return-primary" type="button"');expect(html).not.toContain('Your recent suggestions</h2>');
 expect(html).not.toMatch(/\/home\/|\/Users\//);
});
