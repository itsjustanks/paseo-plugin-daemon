const task = await taskSpace(112);
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", {width:1440,height:900,deviceScaleFactor:1,mobile:false});
await page.reload();
await page.click('[role="treeitem"][aria-label="client"]');
await page.click('[role="treeitem"][aria-label="client/project-files.tsx"]');
await page.click('[role="treeitem"][aria-label="client/kit.tsx"]');
console.log({space:task.spaceId});
try { const path = MINI_BROWSER.artifactDir + "/desktop.png"; await page.screenshot({path}); console.log({screenshot:path}); } catch(e) { console.log({screenshotError:String(e)}); }
console.log(await page.snapshot());
