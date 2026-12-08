const task = await taskSpace(MINI_BROWSER.spaceName);
const page = task.page("p1");
await page.goto("file:///tmp/bb-project-explorer-thr_tknm6cquwx.html");
console.log({space:task.spaceId,page:page.label});
console.log(await page.snapshot());
