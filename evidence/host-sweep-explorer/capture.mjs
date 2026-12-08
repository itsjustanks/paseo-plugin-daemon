const task = await taskSpace(MINI_BROWSER.spaceName), page = task.page("p1");
console.log({space:task.spaceId});
await page.cdp("Emulation.setDeviceMetricsOverride", {width:1440,height:900,deviceScaleFactor:1,mobile:false});
await page.goto("file:///tmp/superpowers-explorer-fixture.html?projects");
console.log(await page.snapshot());
