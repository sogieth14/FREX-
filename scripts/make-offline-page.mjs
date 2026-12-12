// Builds android-shell/www/offline.html: a self-contained first-aid page built
// into the Android app, shown if the phone has never opened FREX with data.
// Steps come from lib/first-aid.ts, so the app and this page never disagree.
// Run: node scripts/make-offline-page.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const ts = require("typescript");
const src = readFileSync(join(root, "lib/first-aid.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const { CONDITIONS, CONDITION_IDS } = mod;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const data = CONDITION_IDS.map((id) => ({ id, label: CONDITIONS[id].label, hint: CONDITIONS[id].hint, priority: CONDITIONS[id].priority, steps: CONDITIONS[id].steps }));
const logo = readFileSync(join(root, "public/logo.svg"), "utf8").replace(/<\?xml[^>]*>/, "");

const html = `<!doctype html>
<html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>FREX offline</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0d1012;color:#f1f3f4;font:17px/1.45 system-ui,"Segoe UI",sans-serif;padding:16px 16px 40px}
header{display:flex;align-items:center;gap:10px;font-weight:800;font-size:22px;letter-spacing:.04em}header svg{width:28px;height:28px}
.note{background:#1a2024;border-radius:12px;padding:12px 14px;color:#adb6bc;margin:14px 0}
.calls{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px 0}
a.call{display:block;text-align:center;padding:16px;border-radius:999px;font-weight:800;font-size:20px;text-decoration:none}
.c767{background:#f1f3f4;color:#0d1012}.c112{background:#242c31;color:#f1f3f4}
h1{font-size:34px;line-height:1;text-transform:uppercase;margin:18px 0 6px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
button.pick{text-align:left;padding:12px;border-radius:12px;background:#14181b;color:#f1f3f4;border:2px solid #2b3439;font:inherit}
button.pick small{display:block;color:#adb6bc;font-size:13px}button.pick[aria-pressed=true]{border-color:#D92D3A;background:#2a1519}
button.go{width:100%;margin-top:12px;padding:18px;border-radius:999px;border:0;background:#D92D3A;color:#fff;font:800 19px system-ui}
ol{padding:0;list-style:none;counter-reset:s}ol li{counter-increment:s;background:#14181b;border-radius:12px;padding:14px 14px 14px 58px;margin:8px 0;position:relative}
ol li::before{content:counter(s);position:absolute;left:14px;top:14px;width:30px;height:30px;border-radius:50%;background:#D92D3A;display:grid;place-items:center;font-weight:800}
ol li b{display:block;font-size:20px;line-height:1.2}ol li span{color:#adb6bc}
.retry{color:#adb6bc;text-decoration:underline;background:none;border:0;font:inherit;padding:0}
</style></head><body>
<header>${logo.replace("<svg", '<svg aria-hidden="true"')} FREX</header>
<p class="note">No connection. Calls still work, and these first-aid steps are saved in the app. <button class="retry" onclick="location.href='https://first-responder-mu.vercel.app/'">Try again</button></p>
<div class="calls"><a class="call c767" href="tel:767">Call 767</a><a class="call c112" href="tel:112">Call 112</a></div>
<h1>What do you see?</h1><p style="color:#adb6bc;margin:0 0 10px">Tap everything that applies.</p>
<div class="grid" id="grid"></div><button class="go" id="go">Show me what to do</button>
<ol id="steps"></ol>
<p class="note">Based on Red Cross, WHO and ILCOR first-aid guidance. FREX supports you; it does not replace emergency services.</p>
<script>
const C=${JSON.stringify(data)};const picked=new Set();const g=document.getElementById('grid');
C.forEach(c=>{const b=document.createElement('button');b.className='pick';b.setAttribute('aria-pressed','false');b.innerHTML='<strong>'+c.label+'</strong><small>'+c.hint+'</small>';b.onclick=()=>{picked.has(c.id)?picked.delete(c.id):picked.add(c.id);b.setAttribute('aria-pressed',picked.has(c.id))};g.appendChild(b)});
const SAFE={text:"Check it is safe to help.",detail:"Watch for traffic, fire, wires or falling things."},CALL={text:"Call 767 or 112 now.",detail:"Say where you are. Put the phone on speaker."},STAY={text:"Stay with them until help arrives.",detail:"Keep checking they are breathing."};
document.getElementById('go').onclick=()=>{const list=C.filter(c=>picked.has(c.id)).sort((a,b)=>a.priority-b.priority);const seen=new Set();let out=[];
if(!list.length)out=[SAFE,CALL,STAY];list.forEach(c=>c.steps.forEach(s=>{const k=s.clip==='shock'?'shock':s.text;if(!seen.has(k)){seen.add(k);out.push(s)}}));
if(!out.some(s=>s.text===STAY.text))out.push(STAY);
const ol=document.getElementById('steps');ol.innerHTML=out.map(s=>'<li><b>'+s.text+'</b>'+(s.detail?'<span>'+s.detail+'</span>':'')+'</li>').join('');ol.scrollIntoView({behavior:'smooth'})};
</script></body></html>`;

mkdirSync(join(root, "android-shell/www"), { recursive: true });
writeFileSync(join(root, "android-shell/www/offline.html"), html);
writeFileSync(
  join(root, "android-shell/www/index.html"),
  `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=https://first-responder-mu.vercel.app/"><title>FREX</title><body style="background:#0d1012"></body>`,
);
console.log("wrote android-shell/www/offline.html (" + html.length + " bytes)");
