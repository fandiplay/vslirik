const {chromium}=require('playwright');
const fs=require('node:fs/promises');const path=require('node:path');
(async()=>{
 const out=path.join(__dirname,'..','songs',process.env.SONG||'aitakatta','previews');await fs.mkdir(out,{recursive:true});
 const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:540,height:960},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.location().url.endsWith('favicon.ico'))errors.push(m.text())});
  await page.goto(process.env.STUDIO_URL||`http://127.0.0.1:8790/studio/player.html?song=${process.env.SONG||'aitakatta'}&capture=1`);
  await page.waitForFunction(()=>window.webContentStudio?.ready,null,{timeout:30000});
  await page.evaluate(()=>window.webContentStudio.reset({width:540,height:960}));
  const times=[4.8,9.8,14.8,21.8,28.85,35.9,40.2,45.9,48.8,60.8,66.9,69.5];const frames=[];
  for(let i=0;i<times.length;i++){
   const t=times[i];const diagnostic=await page.evaluate(t=>window.__seek(t),t);
   frames.push({t,...diagnostic});await page.locator('#stage').screenshot({path:path.join(out,`frame-${String(i).padStart(2,'0')}.png`)});
  }
  await fs.writeFile(path.join(out,'diagnostics.json'),JSON.stringify({errors,frames},null,2));
  console.log(JSON.stringify({errors,frames},null,2));
  if(errors.length||frames.some(f=>!f.finite)||frames.at(-1).lastLineWorldY < -485)throw new Error('Visual diagnostics failed');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
