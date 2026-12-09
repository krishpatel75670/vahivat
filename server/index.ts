import { initSalaries, postSalaries, indiaDate } from './salaries.ts';
import { createServer } from 'node:http';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve, extname, dirname, sep } from 'node:path';
import { categories, relations, children, genders } from '../shared.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Kind } from '../shared.ts';

const prod=process.env.NODE_ENV==='production';
const port=Number(process.env.PORT || 3000);
const origin=new URL(process.env.VAHIVAT_ORIGIN || 'http://localhost:'+port).origin;
if(prod&&!origin.startsWith('https://')) throw new Error('Production requires VAHIVAT_ORIGIN=https://your-domain.');
const dbPath=process.env.VAHIVAT_DB || 'data/vahivat.sqlite';
if(dbPath!==':memory:') mkdirSync(dirname(dbPath),{recursive:true,mode:0o700});
const db=new DatabaseSync(dbPath);
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS families(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY, familyId INTEGER NOT NULL REFERENCES families, relativeId INTEGER REFERENCES members, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('main','member')), relation TEXT NOT NULL, gender TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', passwordRequired INTEGER NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX IF NOT EXISTS main_per_family ON members(familyId) WHERE role='main';
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, memberId INTEGER NOT NULL REFERENCES members, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_exp ON sessions(expires);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, memberId INTEGER NOT NULL REFERENCES members, kind TEXT NOT NULL CHECK(kind IN ('expense','income')), title TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), place TEXT NOT NULL, date TEXT NOT NULL, deletedAt INTEGER);
CREATE INDEX IF NOT EXISTS entries_member ON entries(memberId,date DESC);
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, entryId INTEGER NOT NULL REFERENCES entries, requestedBy INTEGER NOT NULL REFERENCES members, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')), createdAt INTEGER NOT NULL, reviewedBy INTEGER REFERENCES members, reviewedAt INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS pending_entry ON requests(entryId) WHERE status='pending';
CREATE TABLE IF NOT EXISTS throttles(key TEXT PRIMARY KEY, start INTEGER NOT NULL, count INTEGER NOT NULL);
`);
if(!db.prepare('PRAGMA table_info(members)').all().some(column=>column.name==='removedAt')){
 db.exec('ALTER TABLE members ADD COLUMN removedAt INTEGER');
}
initSalaries(db);
async function derive(p:string,salt:Buffer){return await new Promise<Buffer>((ok,fail)=>scrypt(p,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,key)=>e?fail(e):ok(key)));}
async function passHash(p:string){const salt=randomBytes(16);return salt.toString('hex')+':'+(await derive(p,salt)).toString('hex');}
const dummy=await passHash(randomBytes(24).toString('hex'));
async function verify(p:string,stored:string){const [salt,key]=stored.split(':');return timingSafeEqual(await derive(p,Buffer.from(salt,'hex')),Buffer.from(key,'hex'));}
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
type Row=Record<string,any>;
const row=(s:string,...params:(string|number|null)[])=>db.prepare(s).get(...params) as Row|undefined;
const all=(s:string,...params:(string|number|null)[])=>db.prepare(s).all(...params) as Row[];
const run=(s:string,...params:(string|number|null)[])=>db.prepare(s).run(...params);
const maxMoney=99_999_999_999;
function atomic<T>(f:()=>T):T{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}
function slug(s:string){return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,40)||'member';}
function username(base:string){let u=base;for(let i=2;row('SELECT id FROM members WHERE username=?',u);i++)u=base+'-'+i;return u;}
if(process.argv[2]==='setup'){
 const name=process.argv[3]?.trim(),family=process.argv[4]?.trim();
 if(!name||name.length>80||!family||family.length>80){console.error('Usage: node server/index.ts setup "Main member name" "Family name"');process.exit(1);}
 const p=randomBytes(18).toString('base64url'),h=await passHash(p);
 const u=atomic(()=>{const id=Number(run('INSERT INTO families(name) VALUES(?)',family).lastInsertRowid);const u=username(slug(name));run("INSERT INTO members(familyId,name,username,password,role,relation,gender) VALUES(?,?,?,?,'main','main','preferNot')",id,name,u,h);return u;});
 console.log('Username: '+u+'\nOne-time password: '+p+'\nChange this password at first sign-in.');process.exit();
}
class Problem extends Error{ status:number;code:string; constructor(status:number,code:string){super(code);this.status=status;this.code=code;} }
const bad=(code='invalid')=>{throw new Problem(400,code);};
function str(b:Row,k:string,min:number,max:number){const s=b[k];if(typeof s!=='string'||s.length>max||s.trim().length<min)bad(k==='password'?'passwordRule':'invalid');return (s as string).trim();}
const cookieName=prod?'__Host-vahivat':'vahivat';
const normalSessionSeconds=12*3600;
function sessionSeconds(b:Row){return b.rememberDevice===true?30*24*3600:normalSessionSeconds;}
function cookie(res:ServerResponse,token:string,seconds:number){res.setHeader('Set-Cookie',cookieName+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds+(prod?'; Secure':''));}
function token(req:IncomingMessage){return req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1]||'';}
function newSession(res:ServerResponse,id:number,age:number){const t=randomBytes(32).toString('hex');run('INSERT INTO sessions VALUES(?,?,?)',hash(t),id,Date.now()+age*1000);cookie(res,t,age);}
function requireMain(m:Row){if(m.role!=='main')throw new Problem(403,'denied');}
function checkLimit(key:string,limit:number){const now=Math.floor(Date.now()/900000);const h=hash(key);const n=row('INSERT INTO throttles VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN start=excluded.start THEN count+1 ELSE 1 END,start=excluded.start RETURNING count',h,now)!.count;if(n>limit)throw new Problem(429,'slow');}
async function body(req:IncomingMessage):Promise<Row>{
 if(!req.headers['content-type']?.startsWith('application/json'))throw new Problem(415,'invalid');
 let size=0;const chunks:Buffer[]=[];for await(const c of req){size+=c.length;if(size>16_384)throw new Problem(413,'invalid');chunks.push(c);}
 let b:unknown;try{b=JSON.parse(Buffer.concat(chunks).toString());}catch{bad();}
 if(!b||typeof b!=='object'||Array.isArray(b))bad();return b as Row;
}
function json(res:ServerResponse,status:number,data:any){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));}
function entryById(id:number,m:Row){const e=row('SELECT e.* FROM entries e JOIN members n ON n.id=e.memberId WHERE e.id=? AND n.familyId=? AND e.deletedAt IS NULL',id,m.familyId);if(!e)throw new Problem(404,'notFound');return e;}

function profileFields(b:Row){
 const phone=b.phone===undefined?'':str(b,'phone',0,20);
 const gender=b.gender===undefined?'preferNot':str(b,'gender',1,24);
 if(!genders.some(x=>x===gender))bad();
 if(phone&&(!/^\+?[0-9 ()-]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))))bad('phoneRequired');
 return {phone,gender};
}
function snapshot(m:Row){
 postSalaries(db);
 const members=all(`SELECT m.id,m.name,m.username,m.relation,m.relativeId,m.gender,m.role,m.removedAt,
 COALESCE(SUM(CASE WHEN e.kind='income' THEN e.amount ELSE 0 END),0) income,COALESCE(SUM(CASE WHEN e.kind='expense' THEN e.amount ELSE 0 END),0) expense
 FROM members m LEFT JOIN entries e ON e.memberId=m.id AND e.deletedAt IS NULL WHERE m.familyId=? GROUP BY m.id ORDER BY m.id`,m.familyId);
 const me={...members.find(x=>x.id===m.id),phone:m.phone};
 const family=row('SELECT name FROM families WHERE id=?',m.familyId)!.name;
 if(m.passwordRequired)return {me,family,members:[],entries:[],requests:[],passwordRequired:true};
 return {me,family,members,salaries:all('SELECT s.id,s.memberId,s.title,s.amount,s.payday,s.nextDate FROM salaries s JOIN members n ON n.id=s.memberId WHERE n.familyId=? AND s.active=1 ORDER BY s.nextDate,s.id',m.familyId),entries:all('SELECT e.id,e.memberId,e.kind,e.title,e.category,e.amount,e.place,e.date FROM entries e JOIN members n ON n.id=e.memberId WHERE n.familyId=? AND deletedAt IS NULL ORDER BY date DESC,e.id DESC',m.familyId),
 requests:all('SELECT r.id,r.entryId,r.reason,r.status,e.title,a.name requester FROM requests r JOIN entries e ON e.id=r.entryId JOIN members a ON a.id=r.requestedBy WHERE a.familyId=? AND (r.status=\'pending\' OR ? OR r.requestedBy=?) ORDER BY r.id DESC',m.familyId,m.role==='main'?1:0,m.id),passwordRequired:false};
}
const site=resolve(process.env.VAHIVAT_WEB_DIR || 'dist');
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.ttf':'font/ttf','.json':'application/json'};
const server=createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
 if(prod)res.setHeader('Strict-Transport-Security','max-age=31536000');
 try{
 const path=new URL(req.url||'/',origin).pathname, method=req.method;
 if(path==='/health'&&(method==='GET'||method==='HEAD')){
  res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end(method==='HEAD'?undefined:'ok');
  return;
 }
 if(!path.startsWith('/api/')){
  if(method!=='GET'&&method!=='HEAD')throw new Problem(405,'invalid');
  const f=resolve(site,'.'+decodeURIComponent(path==='/'?'/index.html':path));
  if(!f.startsWith(site+sep)||!existsSync(f)||!statSync(f).isFile())throw new Problem(404,'notFound');
  res.writeHead(200,{'Content-Type':types[extname(f)]||'application/octet-stream','Cache-Control':extname(f)==='.html'?'no-cache':'public, max-age=3600'});
  if(method==='HEAD')res.end();else createReadStream(f).pipe(res);return;
 }
 if(method!=='GET'&&req.headers.origin!==origin) throw new Problem(403,'denied');
 if(method==='POST'&&path==='/api/register'){
  checkLimit('register:'+req.socket.remoteAddress,8);
  const b=await body(req);
  const name=str(b,'name',1,80),family=str(b,'family',1,80),base=slug(name);
  const {phone,gender}=profileFields(b);
  const password=b.password;
  if(typeof password!=='string'||password.trim().length<10||password.length>128||password.toLowerCase().includes(base))bad('passwordRule');
  const stored=await passHash(password);
  const owner=atomic(()=>{
   const familyId=Number(run('INSERT INTO families(name) VALUES(?)',family).lastInsertRowid);
   const id=Number(run("INSERT INTO members(familyId,name,username,password,role,relation,gender,phone,passwordRequired) VALUES(?,?,?,?,'main','main',?,?,0)",familyId,name,username(base),stored,gender,phone).lastInsertRowid);
   newSession(res,id,sessionSeconds(b));
   return row('SELECT * FROM members WHERE id=?',id)!;
  });
  return json(res,201,snapshot(owner));
 }
 if(method==='POST'&&path==='/api/login'){
   const b=await body(req);
   const u=str(b,'username',1,120).normalize('NFKC').toLowerCase(),p=typeof b.password==='string'?b.password:'';
   const ip=req.socket.remoteAddress||'unknown';
   checkLimit('ip:'+ip,80);checkLimit('u:'+u,8);
   if(p.length>128)throw new Problem(401,'badLogin');
   const a=row('SELECT * FROM members WHERE username=? AND removedAt IS NULL',u);
   const good=await verify(p,a?.password||dummy);
   if(!a||!good||!row('SELECT id FROM members WHERE id=? AND password=? AND removedAt IS NULL',a.id,a.password))throw new Problem(401,'badLogin');
   run('DELETE FROM sessions WHERE expires<=?',Date.now());
   run('DELETE FROM throttles WHERE start<?',Math.floor(Date.now()/900000)-3);
   const prior=token(req);if(prior)run('DELETE FROM sessions WHERE token=?',hash(prior));
   newSession(res,a.id,sessionSeconds(b));return json(res,200,snapshot(a));
 }
 const t=token(req);
 const m=t&&/^[a-f0-9]{64}$/.test(t)?row('SELECT m.*,s.expires AS sessionExpires FROM sessions s JOIN members m ON m.id=s.memberId WHERE s.token=? AND s.expires>? AND m.removedAt IS NULL',hash(t),Date.now()):null;
 if(!m)throw new Problem(401,'signInRequired');
 if(method==='POST'&&path==='/api/logout'){run('DELETE FROM sessions WHERE token=?',hash(t));cookie(res,'',0);return json(res,200,{ok:true});}
 if(method==='GET'&&path==='/api/state')return json(res,200,snapshot(m));
 if(method==='POST'&&path==='/api/password'){
  const b=await body(req);const p=b.password;
  if(typeof p!=='string'||p.trim().length<10||p.length>128||p.toLowerCase().includes(m.username.toLowerCase()))bad('passwordRule');
  const old=b.oldPassword;checkLimit('pw:'+m.id,8);
  if(typeof old!=='string'||old.length>128||!await verify(old,m.password))throw new Problem(400,'badLogin');
  if(p===old)bad('differentPassword');
  const h=await passHash(p);
  atomic(()=>{const change=run('UPDATE members SET password=?,passwordRequired=0 WHERE id=? AND password=? AND removedAt IS NULL',h,m.id,m.password);if(!change.changes)throw new Problem(409,'signInRequired');run('DELETE FROM sessions WHERE memberId=?',m.id);newSession(res,m.id,Math.max(1,Math.ceil((m.sessionExpires-Date.now())/1000)));});
  m.passwordRequired=0;return json(res,200,snapshot(m));
 }
 if(m.passwordRequired)throw new Problem(403,'changeFirst');
 const removeMember=path.match(/^\/api\/members\/(\d+)$/);
 if(method==='DELETE'&&removeMember){
  requireMain(m);
  const id=Number(removeMember[1]);
  if(id===m.id)throw new Problem(403,'denied');
  atomic(()=>{
   const result=run("UPDATE members SET removedAt=?,password='',phone='' WHERE id=? AND familyId=? AND role='member' AND removedAt IS NULL",Date.now(),id,m.familyId);
   if(!result.changes)throw new Problem(404,'notFound');
   run('UPDATE salaries SET active=0 WHERE memberId=?',id);
   run('DELETE FROM sessions WHERE memberId=?',id);
  });
  return json(res,200,snapshot(m));
 }
 if(method==='POST'&&path==='/api/members'){
  requireMain(m);const b=await body(req);const name=str(b,'name',1,80),relation=str(b,'relation',1,24);
  const {phone,gender}=profileFields({...b,gender:str(b,'gender',1,24)});
  if(!relations.some(x=>x===relation))bad();
  if(!phone&&!children.includes(relation))bad('phoneRequired');

  const relativeId=b.relativeId==null?m.id:b.relativeId;
  if(!Number.isSafeInteger(relativeId))bad();
  const p=b.password;const base=slug(m.name)+'.'+slug(name);
  if(typeof p!=='string'||p.trim().length<10||p.length>128||p.toLowerCase().includes(base))bad('passwordRule');
  const h=await passHash(p);
  const u=atomic(()=>{if(!row('SELECT id FROM members WHERE id=? AND familyId=? AND removedAt IS NULL',relativeId,m.familyId))bad();const u=username(base);run("INSERT INTO members(familyId,relativeId,name,username,password,role,relation,gender,phone) VALUES(?,?,?,?,?,'member',?,?,?)",m.familyId,relativeId,name,u,h,relation,gender,phone);return u;});
  return json(res,201,{...snapshot(m),newUsername:u});
 }
 const stopSalary=path.match(/^\/api\/salaries\/(\d+)$/);
 if(stopSalary&&method==='DELETE'){
  postSalaries(db);
  const changed=run('UPDATE salaries SET active=0 WHERE id=? AND active=1 AND memberId IN (SELECT id FROM members WHERE familyId=? AND (id=? OR ?))',Number(stopSalary[1]),m.familyId,m.id,m.role==='main'?1:0);
  if(!changed.changes)throw new Problem(404,'notFound');
  return json(res,200,snapshot(m));
 }
 const schedule=method==='POST'&&path==='/api/salaries';
 const match=path.match(/^\/api\/entries\/(\d+)(\/request)?$/);
 if(schedule||(method==='POST'&&path==='/api/entries')||(method==='PATCH'&&match&&!match[2])){
  const old=match?entryById(Number(match[1]),m):null;
  const b=await body(req);const kind=b.kind as Kind;
  if(kind!=='expense'&&kind!=='income')bad();
  const category=str(b,'category',1,20),title=str(b,'title',1,120),place=str(b,'place',0,120),date=str(b,'date',10,10);
  if(!(categories[kind] as readonly string[]).includes(category)||!/^\d{4}-\d\d-\d\d$/.test(date))bad();
  const dt=new Date(date+'T00:00:00Z');if(!Number.isFinite(dt.getTime())||dt.toISOString().slice(0,10)!==date)bad();
  const amount=b.amount;if(!Number.isSafeInteger(amount)||amount<1||amount>maxMoney)bad('invalidAmount');
  if(schedule){
   if(kind!=='income'||category!=='salary'||date.slice(0,7)<indiaDate().slice(0,7)||date>'9998-12-31')bad('invalidPayday');
   const saved=run('INSERT INTO salaries(memberId,title,place,amount,payday,nextDate) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',m.id,title,place,amount,Number(date.slice(8)),date);
   if(!saved.changes)throw new Problem(409,'salaryExists');
  }else if(old){if(row("SELECT id FROM requests WHERE entryId=? AND status='pending'",old.id))throw new Problem(409,'pendingEdit');if(!run('UPDATE entries SET kind=?,category=?,title=?,place=?,date=?,amount=? WHERE id=? AND deletedAt IS NULL',kind,category,title,place,date,amount,old.id).changes)throw new Problem(404,'notFound');}
  else run('INSERT INTO entries(memberId,kind,category,title,place,date,amount) VALUES(?,?,?,?,?,?,?)',m.id,kind,category,title,place,date,amount);
  return json(res,200,snapshot(m));
 }
 if(method==='POST'&&match?.[2]){
  const b=await body(req),id=Number(match[1]),reason=str(b,'reason',0,240);
  atomic(()=>{entryById(id,m);run('INSERT OR IGNORE INTO requests(entryId,requestedBy,reason,createdAt) VALUES(?,?,?,?)',id,m.id,reason,Date.now());});
  return json(res,200,snapshot(m));
 }
 const review=path.match(/^\/api\/requests\/(\d+)$/);
 if(method==='POST'&&review){
  requireMain(m);const b=await body(req);if(!['approved','rejected'].includes(b.decision))bad();
  atomic(()=>{const r=row('SELECT r.id,r.entryId,r.status FROM requests r JOIN entries e ON e.id=r.entryId JOIN members n ON n.id=e.memberId WHERE r.id=? AND n.familyId=?',Number(review[1]),m.familyId);
   if(!r)throw new Problem(404,'notFound');if(r.status!=='pending')throw new Problem(409,'alreadyReviewed');
   run('UPDATE requests SET status=?,reviewedBy=?,reviewedAt=? WHERE id=?',b.decision,m.id,Date.now(),r.id);
   if(b.decision==='approved')run('UPDATE entries SET deletedAt=? WHERE id=? AND deletedAt IS NULL',Date.now(),r.entryId);
  });
  return json(res,200,snapshot(m));
 }
 throw new Problem(404,'notFound');
 }catch(e){if(e instanceof Problem)return json(res,e.status,{error:e.code});console.error(e instanceof Error?e.message:'Unexpected error');json(res,500,{error:'serverError'});}
});
postSalaries(db);
const salaryTimer=setInterval(()=>{
 try{postSalaries(db);}catch{console.error('Monthly salary posting failed; will retry');}
},60000);
salaryTimer.unref();
server.once('close',()=>clearInterval(salaryTimer));
server.requestTimeout=20000;server.headersTimeout=10000;server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Vahivat listening on '+origin));
if(process.env.RENDER==='true'&&process.env.RENDER_EXTERNAL_URL){
 const healthUrl=new URL('/health',process.env.RENDER_EXTERNAL_URL);
 const timer=setInterval(async()=>{
  try{
   const result=await fetch(healthUrl,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!result.ok)console.warn('Health check returned HTTP',result.status);
  }catch{console.warn('Public health check did not complete');}
 },4*60*1000);
 timer.unref();
 server.once('close',()=>clearInterval(timer));
}
