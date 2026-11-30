import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDemoServer} from '../src/app.js';

test('approved logo and favicon are served and referenced on home and article pages',async()=>{
  const server=createDemoServer({});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try{
    for(const path of ['/','/articles','/articles/mcp-deploy-how-it-works']){
      const response=await fetch(base+path);assert.equal(response.status,200,path);
      const html=await response.text();
      assert.match(html,/<link rel="icon" type="image\/png" href="\/favicon\.png\?v=38b854504093">/,path);
      assert.match(html,/<img src="\/assets\/vibehosting-logo\.png\?v=38b854504093"[^>]*alt=""[^>]*width="48"[^>]*height="48"/,path);
    }
    for(const path of ['/assets/vibehosting-logo.png?v=38b854504093','/favicon.png?v=38b854504093','/favicon.ico']){
      const response=await fetch(base+path);assert.equal(response.status,200,path);
      assert.equal(response.headers.get('content-type'),'image/png',path);
      assert.equal(response.headers.get('cache-control'),'no-store',path);
      const bytes=Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',path);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),'38b854504093b425995a63c47383d9ec8065fcb05a86602abfe5b8aeb4787bb2',path);
    }
  }finally{await new Promise(resolve=>server.close(resolve));}
});
