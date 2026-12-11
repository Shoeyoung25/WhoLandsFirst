const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  for (const [w,h,name,dark] of [[1360,900,'desk',false],[420,900,'phone',false],[1360,900,'dark',true]]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: dark?'dark':'light' });
    p.on('console', m => { if (m.type()==='error') errs.push(name+': '+m.text()); }); p.on('pageerror', e => errs.push(name+': '+e.message));
    await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(2500);
    await p.screenshot({ path: `/tmp/claude-0/s/572490890260/scratchpad/${name}.png`, fullPage: name!=='dark' });
    if(name==='desk'){ await p.click('tr[data-id]'); await p.waitForTimeout(300); await p.screenshot({path:'/tmp/claude-0/s/572490890260/scratchpad/desk_story.png', fullPage:true}); }
  }
  console.log(errs.join('\n')||'no errors'); await b.close();
})();
