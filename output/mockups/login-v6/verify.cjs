const {chromium}=require('C:/Users/COMERCIAL/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path=require('path');
const {pathToFileURL}=require('url');
(async()=>{
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1.5});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
await page.waitForTimeout(500);await page.screenshot({path:path.join(__dirname,'SIGMA_Intro.png')});
await page.waitForFunction(()=>getComputedStyle(document.querySelector('#intro')).visibility==='hidden' && getComputedStyle(document.querySelector('#app')).opacity==='1');await page.screenshot({path:path.join(__dirname,'SIGMA_Login.png')});
if(await page.locator('#app').evaluate(e=>e.inert))throw Error('Intro not dismissed');
await page.locator('#email').fill('demo@example.com');await page.locator('#password').fill('demo-only');
await page.getByRole('button',{name:'Mostrar contraseña'}).click();
if(await page.locator('#password').getAttribute('type')!=='text')throw Error('Reveal failed');
await page.getByRole('button',{name:'Ingresar',exact:true}).click();
if(!(await page.locator('.status').innerText()).includes('demostración'))throw Error('Demo state missing');
await page.setViewportSize({width:390,height:844});await page.reload();await page.waitForFunction(()=>getComputedStyle(document.querySelector('#intro')).visibility==='hidden' && getComputedStyle(document.querySelector('#app')).opacity==='1');
if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile overflow');
await page.screenshot({path:path.join(__dirname,'SIGMA_Login_Movil.png'),fullPage:true});
await page.emulateMedia({reducedMotion:'reduce'});await page.reload();
if(await page.locator('#app').evaluate(e=>e.inert))throw Error('Reduced motion inaccessible');
await browser.close();if(errors.length)throw Error(errors.join('\n'));
console.log('PASS: intro, reveal, validation/demo, mobile overflow, reduced motion, no runtime errors.');
})();

