import assert from 'node:assert/strict';
import test from 'node:test';
import {devTunnelHost,sameOrigin} from '../src/lib/request-origin.ts';

test('tunnel origin is exact and development-only; default CSRF remains unchanged',t=>{
  const previous={NODE_ENV:process.env.NODE_ENV,DEV_TUNNEL_HOST:process.env.DEV_TUNNEL_HOST};
  t.after(()=>{for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;});
  const host=`${crypto.randomUUID()}.example`;
  const request=origin=>new Request('http://localhost:3009/api/embarques',{headers:{host:'localhost:3009',...(origin===null?{}:{origin})}});
  process.env.NODE_ENV='development';process.env.DEV_TUNNEL_HOST=host;
  assert.equal(devTunnelHost(),host);
  assert.equal(sameOrigin(request(`https://${host}`)),true);
  for(const origin of [null,'null',`http://${host}`,`https://${host}:444`,`https://other.${host}`,`https://${host}/`])assert.equal(sameOrigin(request(origin)),false);
  for(const invalid of [`*.${host}`,`https://${host}`,`${host}:443`,`${host}/`]){
    process.env.DEV_TUNNEL_HOST=invalid;assert.equal(devTunnelHost(),undefined);
    assert.equal(sameOrigin(request(`https://${host}`)),false);
  }
  delete process.env.DEV_TUNNEL_HOST;
  assert.equal(sameOrigin(request(`https://${host}`)),false);
  assert.equal(sameOrigin(request('http://localhost:3009')),true);
  process.env.DEV_TUNNEL_HOST=host;
  for(const mode of ['production','test']){
    process.env.NODE_ENV=mode;assert.equal(devTunnelHost(),undefined);
    assert.equal(sameOrigin(request(`https://${host}`)),false);
    assert.equal(sameOrigin(request('http://localhost:3009')),true);
  }
});
