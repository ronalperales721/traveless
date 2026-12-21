import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {homeSlides} from '../src/app/home-slides.ts';
const require=createRequire(import.meta.url);
test('carousel server component output has five local bilingual slides, inactive controls and priority first image',async()=>{
 let source=await readFile(new URL('../src/app/home-carousel.tsx',import.meta.url),'utf8');
 source=source.replace("'react'",JSON.stringify(pathToFileURL(require.resolve('react')).href)).replace("'./home-slides'",JSON.stringify(new URL('../src/app/home-slides.ts',import.meta.url).href));
 const js=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.ESNext}}).outputText;
 const compiledSource=`import React from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};${js}`;
 const {HomeCarousel}=await import(`data:text/javascript;base64,${Buffer.from(compiledSource).toString('base64')}`);
 for(const lang of ['es','en']){
  const html=renderToStaticMarkup(React.createElement(HomeCarousel,{lang}));
  assert.equal((html.match(/aria-roledescription="slide"/g)||[]).length,5);
  assert.equal((html.match(/hidden=""/g)||[]).length,4);
  assert.equal((html.match(/aria-current="true"/g)||[]).length,1);
  assert.equal((html.match(/loading="lazy"/g)||[]).length,4);
  assert.match(html,/fetchPriority="high"/);assert.doesNotMatch(html,/aria-live/);
  assert.equal((html.match(/disabled=""/g)||[]).length,5);
  for(const slide of homeSlides){assert.ok(slide[lang].alt);const data=await readFile(new URL(`../public/images/titicaca/${slide.image}.webp`,import.meta.url));assert.ok(data.length<250000);assert.equal(data.toString('ascii',8,12),'WEBP');}
 }
});

