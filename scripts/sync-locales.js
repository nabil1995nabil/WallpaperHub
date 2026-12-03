"use strict";
const fs=require("node:fs"),path=require("node:path");
const ROOT=path.resolve(__dirname,".."),DIR=path.join(ROOT,"locales");
const MANIFEST=path.join(DIR,"manifest.json"),SOURCE=path.join(DIR,"source.json");
const RTL=new Set(["ar","fa","ur","ps","he","yi","sd","ug","ku"]);
const VAR="__WH_VAR__";
function walk(dir){
 const found=[];
 for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  if([".git",".vercel","node_modules","locales"].includes(item.name))continue;
  const file=path.join(dir,item.name);
  if(item.isDirectory())found.push(...walk(file));
  else if(item.isFile()&&/\.(html|js)$/i.test(item.name)&&!(item.name.toLowerCase().endsWith(".html")&&/^google[a-f0-9]+\.html$/i.test(item.name)))found.push(file);
 }
 return found;
}
function decodeHtml(s){
 return String(s).replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)));
}
function decodeJs(s){
 return String(s).replace(/\\u\{([\da-f]+)\}/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/\\u([\da-f]{4})/gi,(_,n)=>String.fromCharCode(parseInt(n,16))).replace(/\\x([\da-f]{2})/gi,(_,n)=>String.fromCharCode(parseInt(n,16))).replace(/\\n/g,"\n").replace(/\\r/g,"\r").replace(/\\t/g,"\t").replace(/\\(['"\\])/g,"$1");
}
function normalize(s){return decodeHtml(String(s)).normalize("NFC").replace(/\s+/g," ").trim();}
function cleanVisible(s){return normalize(decodeJs(String(s)).replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi," ").replace(/<[^>]*>/g," "));}
function add(set,value){
 const s=cleanVisible(value);
 if(!s||s.length>700||!/[؀-ۿݐ-ݿࢠ-ࣿ]/.test(s))return;
 if(/^[\s\-—–.,:;!?،؛|/\\_+()[\]{}<>]+$/u.test(s))return;
 if(/[{};]|=>|\/\*|\*\/|\b(?:const|let|var|function|return|localStorage|sessionStorage|document|window|try|catch|await|async)\b/i.test(s))return;
 if(/[\x22\x27<>]|[A-Za-z_$][A-Za-z0-9_$]*\\s*(?:===|!==|=>|&&|\\|\\||\\?|\\+|\\.)/.test(s)||/^[,;:=+\/]/.test(s))return;
 set.add(s);
}
function shouldStartRegex(source,index){
 let i=index-1;
 while(i>=0&&/\s/.test(source[i]))i--;
 if(i<0)return true;
 if("([{=:;,!?&|+-*%^~<>".indexOf(source[i])>=0)return true;
 return /\b(?:return|throw|case|delete|typeof|void|new|in|of|yield|await)\s*$/.test(source.slice(0,i+1));
}
function skipRegex(source,index){
 let i=index+1,inClass=false,escaped=false;
 while(i<source.length){
  const ch=source[i++];
  if(escaped){escaped=false;continue;}
  if(ch==="\\"){escaped=true;continue;}
  if(ch==="["&&!inClass){inClass=true;continue;}
  if(ch==="]"&&inClass){inClass=false;continue;}
  if(ch==="/"&&!inClass){while(/[a-z]/i.test(source[i]||""))i++;break;}
  if(ch==="\n"||ch==="\r")break;
 }
 return i;
}
function skipQuoted(source,index,quote){
 let i=index+1,escaped=false,value="";
 while(i<source.length){
  const ch=source[i++];
  if(escaped){value+="\\"+ch;escaped=false;continue;}
  if(ch==="\\"){escaped=true;continue;}
  if(ch===quote)return {end:i,value};
  value+=ch;
 }
 return {end:i,value};
}
function skipExpression(source,index){
 let i=index,depth=1;
 while(i<source.length&&depth>0){
  const ch=source[i],next=source[i+1];
  if(ch==="/"&&next==="/"){const end=source.indexOf("\n",i);i=end<0?source.length:end+1;continue;}
  if(ch==="/"&&next==="*"){const end=source.indexOf("*/",i+2);i=end<0?source.length:end+2;continue;}
  if(ch==="/"&&shouldStartRegex(source,i)){i=skipRegex(source,i);continue;}
  if(ch==="'"||ch==='"'){i=skipQuoted(source,i,ch).end;continue;}
  if(ch.charCodeAt(0)===96){i=skipTemplate(source,i).end;continue;}
  if(ch==="{"){depth++;i++;continue;}
  if(ch==="}"){depth--;i++;continue;}
  i++;
 }
 return i;
}
function skipTemplate(source,index){
 let i=index+1,escaped=false;
 while(i<source.length){
  const ch=source[i],next=source[i+1];
  if(escaped){escaped=false;i++;continue;}
  if(ch==="\\"){escaped=true;i++;continue;}
  if(ch.charCodeAt(0)===96)return {end:i+1};
  if(ch==="$"&&next==="{"){i=skipExpression(source,i+2);continue;}
  i++;
 }
 return {end:i};
}
function readTemplate(source,index){
 let i=index+1,out="",escaped=false;
 while(i<source.length){
  const ch=source[i],next=source[i+1];
  if(escaped){out+="\\"+ch;escaped=false;i++;continue;}
  if(ch==="\\"){escaped=true;i++;continue;}
  if(ch.charCodeAt(0)===96)return {end:i+1,value:out};
  if(ch==="$"&&next==="{"){out+=VAR;i=skipExpression(source,i+2);continue;}
  out+=ch;i++;
 }
 return {end:i,value:out};
}
function addJavaScriptLiteral(set,value){
 let source=String(value).replace(/<(span|i)\b[^>]*class=(["'])[^"']*(?:material-icons|material-symbols|icon-font)[^"']*\2[^>]*>[\s\S]*?<\/\1\s*>/gi," ");
 if(/<[a-z][^>]*>/i.test(source)){
  let match,found=false;const visible=/>\\s*([^<>]+?)\\s*</g;
  while((match=visible.exec(source))){found=true;add(set,match[1]);}
  if(!found)add(set,source.replace(/<[^>]*>/g," "));
 }else add(set,source);
}
function extractJs(source,set){
 let i=0;
 while(i<source.length){
  const ch=source[i],next=source[i+1];
  if(ch==="/"&&next==="/"){const end=source.indexOf("\n",i);i=end<0?source.length:end+1;continue;}
  if(ch==="/"&&next==="*"){const end=source.indexOf("*/",i+2);i=end<0?source.length:end+2;continue;}
  if(ch==="/"&&shouldStartRegex(source,i)){i=skipRegex(source,i);continue;}
  if(ch==="'"||ch==='"'){const token=skipQuoted(source,i,ch);addJavaScriptLiteral(set,token.value);i=token.end;continue;}
  if(ch.charCodeAt(0)===96){const token=readTemplate(source,i);addJavaScriptLiteral(set,token.value);i=token.end;continue;}
  i++;
 }
}
function extractHtml(html,set){
 const scripts=[];
 const withScripts=html.replace(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi,(_,body)=>{scripts.push(body);return " ";});
 const clean=withScripts.replace(/<!--[\s\S]*?-->/g," ").replace(/<(style|noscript|svg|canvas|code|pre|textarea|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi," ");
 let m;const text=/>\s*([^<>]+?)\s*</g;
 while((m=text.exec(clean)))add(set,m[1]);
 const attrs=/\b(?:placeholder|title|aria-label|alt)\s*=\s*(["'])(.*?)\1/gi;
 while((m=attrs.exec(clean)))add(set,m[2]);
 scripts.forEach(script=>extractJs(script,set));
}
function write(file,value){
 const next=JSON.stringify(value,null,2)+"\n";let old="";
 try{old=fs.readFileSync(file,"utf8");}catch(_){}
 if(old===next)return false;
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,next,"utf8");return true;
}
function main(){
 const manifest=JSON.parse(fs.readFileSync(MANIFEST,"utf8")),strings=new Set(),files=walk(ROOT);
 for(const file of files){const source=fs.readFileSync(file,"utf8");if(path.extname(file).toLowerCase()===".html")extractHtml(source,strings);else extractJs(source,strings);}
 const ordered=[...strings].sort((a,b)=>a.localeCompare(b,"ar")),sourceSet=new Set(ordered);let changed=0;
 if(write(SOURCE,{sourceLanguage:"ar",generatedFrom:"visible HTML text, accessibility attributes, inline and external JavaScript string literals and template text",count:ordered.length,strings:ordered}))changed++;
 for(const language of manifest.languages.filter(x=>x.available)){
  const file=path.join(DIR,language.code+".json");
  let pack={code:language.code,name:language.name,nativeName:language.nativeName,direction:language.direction||(RTL.has(language.code.split("-")[0])?"rtl":"ltr"),version:"20261203-local-packs-1",translations:{}};
  try{const old=JSON.parse(fs.readFileSync(file,"utf8"));pack={...pack,...old,translations:{...(old.translations||{})}};}catch(_){}
  pack.code=language.code;pack.name=language.name;pack.nativeName=language.nativeName;pack.direction=language.direction||pack.direction;pack.version="20261203-local-packs-1";
  for(const key of Object.keys(pack.translations)){if(!sourceSet.has(key)&&!String(pack.translations[key]||"").trim())delete pack.translations[key];}
  for(const phrase of ordered)if(!Object.prototype.hasOwnProperty.call(pack.translations,phrase))pack.translations[phrase]="";
  if(write(file,pack))changed++;
 }
 console.log("Synced "+ordered.length+" Arabic UI strings from "+files.length+" HTML/JS files across "+manifest.languages.filter(x=>x.available).length+" active packs; changed "+changed+" file(s).");
}
main();
