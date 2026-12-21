import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
// Use an externally installed Playwright; no project dependency is added.
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({channel:'chrome',headless:true});
const base=process.env.CAROUSEL_TEST_URL??'http://127.0.0.1:3018';
try {
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.clock.install();await page.goto(base);
 const dots=page.locator('.lake-dots button'),count=page.locator('.lake-count');
 await dots.first().waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('.lake-dots button').disabled);
 const value=()=>count.textContent();assert.equal(await value(),'1 / 5');
 await page.clock.runFor(5100);assert.equal(await value(),'2 / 5');
 await page.locator('.lake-copy:visible').hover();await page.clock.runFor(5100);assert.equal(await value(),'2 / 5');
 await page.mouse.move(1200,20);await page.clock.runFor(5100);assert.equal(await value(),'3 / 5');
 await dots.nth(3).focus();await page.clock.runFor(5100);assert.equal(await value(),'3 / 5');
 await page.keyboard.press('Enter');assert.equal(await value(),'4 / 5');
 await page.keyboard.press('ArrowRight');assert.equal(await value(),'5 / 5');
 await page.keyboard.press('ArrowLeft');assert.equal(await value(),'4 / 5');
 await dots.first().click();assert.equal(await value(),'1 / 5');assert.equal(await dots.first().getAttribute('aria-current'),'true');
 await dots.nth(1).focus();await page.keyboard.press('Space');assert.equal(await value(),'2 / 5');
 await page.mouse.move(1200,20);await page.locator('.brand').focus();await page.clock.runFor(5100);assert.equal(await value(),'2 / 5');
 await page.locator('.lake-carousel').dispatchEvent('pointerdown',{clientX:100,clientY:200,pointerType:'touch',button:0});
 await page.clock.runFor(5100);assert.equal(await value(),'2 / 5');
 await page.locator('.lake-carousel').dispatchEvent('pointerup',{clientX:210,clientY:200,pointerType:'touch',button:0});assert.equal(await value(),'3 / 5');
 await page.locator('.lake-carousel').dispatchEvent('pointerdown',{clientX:210,clientY:200,pointerType:'mouse',button:0});
 await page.locator('.lake-carousel').dispatchEvent('pointerup',{clientX:100,clientY:200,pointerType:'mouse',button:0});assert.equal(await value(),'2 / 5');
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto(base+'/?lang=en');await page.waitForFunction(()=>!document.querySelector('.lake-dots button').disabled);
 await page.clock.runFor(11000);assert.equal(await value(),'1 / 5');
 assert.equal(await page.locator('.lake-copy:visible').evaluate(e=>getComputedStyle(e).animationName),'none');
 await dots.nth(2).click();assert.equal(await value(),'3 / 5');
 assert.match(await page.locator('.lake-copy:visible').innerText(),/Would you sleep/);
 for(const width of [1280,360]){
  await page.setViewportSize({width,height:900});await page.goto(base);await page.waitForFunction(()=>!document.querySelector('.lake-dots button').disabled);
  for(let i=0;i<5;i++){await dots.nth(i).click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);const box=await dots.nth(i).boundingBox();assert.ok(box.width>=44&&box.height>=44);}
  await dots.nth(2).click();await page.screenshot({path:`tasks/evidence/carousel-${width}.png`,fullPage:true});
 }
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:360,height:800}});const fallback=await nojs.newPage();await fallback.goto(base);assert.equal(await fallback.locator('.lake-slide:visible').count(),1);assert.equal(await fallback.locator('.lake-dots button:disabled').count(),5);assert.match(await fallback.locator('.lake-slide:visible').innerText(),/El lago/);await nojs.close();
 console.log('PASS carousel: 5s timer, hover/focus/manual pause, keyboard, dots, reduced motion, ES/EN, no-JS, 360/1280 layout; screenshots saved.');
}finally{await browser.close();}
