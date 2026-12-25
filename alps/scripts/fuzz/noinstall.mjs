// npm install なしで src/sim を Node だけで読むための橋渡し：fflate の代わりに Node の zlib を使う。
// 入っていれば本物の fflate を使う。
import { registerHooks } from 'node:module';
const SHIM = `import z from 'node:zlib';
const u=(b)=>new Uint8Array(b);
export const gunzipSync=(b)=>u(z.gunzipSync(b)),gzipSync=(b)=>u(z.gzipSync(b)),inflateSync=(b)=>u(z.inflateRawSync(b)),deflateSync=(b)=>u(z.deflateRawSync(b));
export const strToU8=(s)=>new TextEncoder().encode(s),strFromU8=(b)=>new TextDecoder().decode(b);
export const unzipSync=()=>{throw new Error('fuzz: unzip は使えない')},zipSync=unzipSync;`;
registerHooks({
  resolve(spec, ctx, next) {
    if (spec !== 'fflate') return next(spec, ctx);
    try { return next(spec, ctx); } catch { return { url: `data:text/javascript,${encodeURIComponent(SHIM)}`, shortCircuit: true }; }
  },
});
