import React,{useEffect,useState} from 'react';
import {Pressable,ScrollView,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native';
import type {TextInputProps} from 'react-native';
import {categories,relations,genders,children} from './shared';
import type {Kind,Entry,Member,Snapshot} from './shared';
import {en,gu} from './words';
import {previewApi} from './preview';
const androidApp=process.env.EXPO_PUBLIC_ANDROID_APP==='1';
const demo=process.env.EXPO_PUBLIC_VAHIVAT_PREVIEW==='1';
import type {Word} from './words';
type Lang='en'|'gu';
type Page='removeMember'|'dashboard'|'transactions'|'family'|'requests'|'profile'|'entry'|'addMember'|'request';
type Tone='primary'|'outline'|'warm'|'ghost';
const ink='#142d27', jade='#124a39', muted='#50665d', line='#d9e4dd', bg='#f7f6ef', dark='#10382f';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const money=(n:number,lang:Lang)=>new Intl.NumberFormat(lang==='gu'?'gu-IN':'en-IN',{style:'currency',currency:'INR'}).format(n/100);
const initial=(e?:Entry,kind:Kind='expense')=>({monthly:false,kind:e?.kind||kind,title:e?.title||'',category:e?.category||'', amount:e?(e.amount/100).toFixed(2):'',place:e?.place||'',date:e?.date||today()});
async function api(path:string,method='GET',data?:unknown){
 if(demo)return await previewApi(path,method,data);
 const r=await fetch('/api/'+path,{method,credentials:'same-origin',headers:data===undefined?undefined:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 const result=await r.json();if(!r.ok)throw Error(result.error);return result;
}
function offerPasswordSave(username:string,password:string){
 const browser=window as Window & {PasswordCredential?:new (data:{id:string,password:string})=>Credential};
 if(!browser.PasswordCredential||!navigator.credentials?.store)return;
 try{
  const credential=new browser.PasswordCredential({id:username,password});
  void navigator.credentials.store(credential).catch(()=>{});
 }catch{/* Password-manager availability varies by browser. */}
}
function Btn({label,onPress,tone='outline',selected=false,disabled=false}:{label:string,onPress:()=>void,tone?:Tone,selected?:boolean,disabled?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityState={{selected,disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[s.btn,tone==='primary'&&s.primary,tone==='warm'&&s.warm,tone==='ghost'&&s.ghost,selected&&s.selected,pressed&&{opacity:.72},disabled&&{opacity:.55}]}><Text style={[s.btnText,tone==='primary'&&{color:'#fff'},tone==='ghost'&&{color:'#e6f7ee'},tone==='warm'&&{color:'#712a1d'},selected&&{color:jade}]}>{label}</Text></Pressable>;
}
function Field({label,value,set,hint,...props}:{label:string,value:string,set:(v:string)=>void,hint?:string}&TextInputProps){
 return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={set} placeholderTextColor={muted} style={s.input} {...props}/>{hint&&<Text style={s.muted}>{hint}</Text>}</View>;
}
function Title({children}:{children:React.ReactNode}){return <Text accessibilityRole="header" style={s.sectionTitle}>{children}</Text>}
function Chip({value,label}:{value:string,label:string}){return <View style={[s.chip,value==='pending'&&{backgroundColor:'#fff0d4'},value==='rejected'&&{backgroundColor:'#fbe7e0'}]}><Text style={s.label}>{label}</Text></View>}
function Panel({children}:{children:React.ReactNode}){return <View style={s.panel}>{children}</View>}
export default function App(){
 const {width}=useWindowDimensions();
 const [lang,setLang]=useState<Lang>('gu'),[ready,setReady]=useState(false);
 const [data,setData]=useState<Snapshot|null>(null),[page,setPage]=useState<Page>('dashboard');
 const [err,setErr]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [register,setRegister]=useState(false),[ownerName,setOwnerName]=useState(''),[familyName,setFamilyName]=useState('');
 const [rememberDevice,setRememberDevice]=useState(androidApp);
 const [restoreFailed,setRestoreFailed]=useState(false),[restoreAttempt,setRestoreAttempt]=useState(0);
 const [ownerPhone,setOwnerPhone]=useState(''),[ownerGender,setOwnerGender]=useState('preferNot');
 const [user,setUser]=useState(''),[secret,setSecret]=useState(''),[next,setNext]=useState('');
 const [member,setMember]=useState<number|null>(null),[edit,setEdit]=useState<Entry|null>(null),[target,setTarget]=useState<Entry|null>(null),[reason,setReason]=useState('');
 const [removing,setRemoving]=useState<Member|null>(null),[menuOpen,setMenuOpen]=useState(false);
 const [passwordOpen,setPasswordOpen]=useState(false);
 const [draft,setDraft]=useState(initial());
 const [person,setPerson]=useState({name:'',relation:'',relativeId:null as number|null,phone:'',gender:'',password:''});
 const w=lang==='gu'?gu:en;
 const t=(v:string)=>w[v as Word]||v;
 useEffect(()=>{try{const saved=localStorage.getItem('vahivat-language')==='en'?'en':'gu';setLang(saved);document.documentElement.lang=saved;}catch{};let active=true;
 setReady(false);setRestoreFailed(false);
 api('state').then(state=>{if(active)setData(state);}).catch(e=>{
  if(active&&e.message!=='signInRequired')setRestoreFailed(true);
 }).finally(()=>{if(active)setReady(true);});
 return ()=>{active=false;};
 },[restoreAttempt]);
 const accountId=data?.me.id;
 useEffect(()=>{
  if(!accountId||busy||demo)return;
  let active=true,loading=false;
  async function sync(){
   if(document.hidden||loading)return;
   loading=true;
   try{const state=await api('state');if(active)setData(state);}
   catch(e){if(active&&e instanceof Error&&e.message==='signInRequired'){setData(null);setErr('signInRequired');}}
   finally{loading=false;}
  }
  sync();
  const timer=window.setInterval(sync,30000);
  document.addEventListener('visibilitychange',sync);
  return ()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
 },[accountId,page,busy]);
 const go=(p:Page)=>{setMenuOpen(false);setPasswordOpen(false);setSecret('');setNext('');setPage(p);setErr('');setNotice('');};
 const changeLang=()=>{const n=lang==='en'?'gu':'en';setLang(n);try{localStorage.setItem('vahivat-language',n);document.documentElement.lang=n;}catch{}};
 const task=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setErr('');setNotice('');try{await fn();}catch(e){const code=e instanceof Error?e.message:'network';if(code==='signInRequired')setData(null);setErr(code in w?code:'network');}finally{setBusy(false);}};
 const openEntry=(kind:Kind,e?:Entry)=>{setEdit(e||null);setDraft(initial(e,kind));go('entry');};
 const pick=(m:number|null)=>{setMember(m);go('transactions');};
 const promptDelete=(e:Entry)=>{setTarget(e);setReason('');go('request');};
 const main=data?.me.role==='main', forced=data?.passwordRequired;
 useEffect(()=>{
  if(!androidApp)return;
  function back(event:Event){
   if(menuOpen)setMenuOpen(false);
   else if(register){setRegister(false);setSecret('');}
   else if(passwordOpen)go('profile');
   else if(data&&!forced&&page!=='dashboard')go(page==='entry'||page==='request'?'transactions':page==='addMember'||page==='removeMember'?'family':'dashboard');
   else return;
   event.preventDefault();
  }
  window.addEventListener('vahivat-back',back);
  return ()=>window.removeEventListener('vahivat-back',back);
 });
 const getName=(id:number)=>data?.members.find(m=>m.id===id)?.name||'';
 const options=(labels:readonly string[],value:string,onSelect:(x:string)=>void)=><View style={s.row}>{labels.map(v=><Btn key={v} label={t(v)} selected={v===value} onPress={()=>onSelect(v)}/>)}</View>;
 const rememberChoice=<label className="remember-device"><input type="checkbox" checked={rememberDevice} onChange={e=>setRememberDevice(e.target.checked)}/>{w.rememberDevice}</label>;
 const allIncome=data?.members.reduce((total,m)=>total+m.income,0)||0, allExpense=data?.members.reduce((total,m)=>total+m.expense,0)||0;
 const balance=allIncome-allExpense;
 const flowShare=(amount:number)=>(allIncome+allExpense?100*amount/(allIncome+allExpense):0)+'%';
 const listedMembers=data?.members.filter(m=>!m.removedAt||m.income||m.expense)??[];
 const visibleEntries=data?.entries.filter(e=>member===null||e.memberId===member)??[];
 const netLabel=(value:number)=>value===0?w.even:value>0?w.surplus:w.deficit;
 const monthlySalary=!edit&&draft.monthly&&draft.kind==='income'&&draft.category==='salary';
 const submitEntry=()=>task(async()=>{
  const raw=draft.amount.trim().replace(/[૦-૯]/g, digit=>String(digit.charCodeAt(0)-'૦'.charCodeAt(0)));
  if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(raw))throw Error('invalidAmount');
  const [rupees,paise='']=raw.split('.');
  const amount=Number(rupees)*100+Number(paise.padEnd(2,'0'));
  if(amount<=0)throw Error('invalidAmount');
  const r=await api(edit?'entries/'+edit.id:monthlySalary?'salaries':'entries',edit?'PATCH':'POST',{...draft,amount});
  setData(r);pick(edit?.memberId||data!.me.id);setNotice('saved');
 });
 function branch(m:Member,seen=new Set<number>()):React.ReactNode{
  if(seen.has(m.id))return null;
  const nextSeen=new Set([...seen,m.id]);
  const branches=data?.members.filter(x=>x.relativeId===m.id).map(x=>branch(x,nextSeen)).filter(Boolean);
  if(m.removedAt&&!branches?.length)return null;
  return <View key={m.id} style={s.branch}><View style={s.recordHead}><Pressable accessibilityRole="button" onPress={()=>pick(m.id)} style={s.node}><Text style={s.entryTitle}>{m.name}</Text><Text style={s.muted}>{t(m.relation)}{m.removedAt?' · '+w.formerMember:''}</Text></Pressable>
   {main&&!m.removedAt&&m.role!=='main'&&<Btn label={w.removeMember} tone="warm" onPress={()=>{setRemoving(m);go('removeMember');}}/>}</View>{branches}</View>;
 }
 return <View style={s.root}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
  <link rel="stylesheet" href="/interface.css?v=3"/><link rel="icon" href="/vahivat.png"/>
  <header className="mast"><div className="bar">
   <div className="identity"><img src="/vahivat.png" alt=""/><div><strong>{lang==='gu'?'વહીવટ':'Vahivat'}</strong><small>{w.tag}</small></div></div>
   <div className="controls"><button onClick={changeLang}>{lang==='gu'?'English':'ગુજરાતી'}</button>
   {data&&<button className="mobile-menu" aria-label={w.menu} aria-expanded={menuOpen} aria-controls="navigation" onClick={()=>setMenuOpen(!menuOpen)}><span aria-hidden="true">{menuOpen?'×':'☰'}</span></button>}</div>
  </div>
  {data&&<nav id="navigation" className={'navigation'+(menuOpen?' expanded':'')} aria-label={w.menu}><div className="tabs">
   {!forced&&(['dashboard','transactions','family','requests'] as const).map(n=>{
    const active=n===page||(n==='family'&&['removeMember','addMember'].includes(page))||(n==='transactions'&&['entry','request'].includes(page));
    return <button key={n} aria-current={active?'page':undefined} onClick={()=>n==='transactions'?pick(null):go(n)}>{w[n]}</button>;
   })}
   {!demo&&<>{!forced&&<button aria-current={page==='profile'?'page':undefined} onClick={()=>go('profile')}>{w.profile}</button>}<button disabled={busy} onClick={()=>task(async()=>{await api('logout','POST',{});setData(null);setSecret('');setNext('');go('dashboard');})}>{w.signOut}</button></>}
  </div></nav>}</header>
  <View style={[s.shell,s.content,width<500&&{paddingHorizontal:14}]}>
   {demo&&<View style={s.ok}><Text style={s.label}>{lang==='gu'?'નમૂનો · અહીં સાચી વ્યક્તિગત કે નાણાકીય માહિતી ન લખો. ફરી ખોલવાથી ફેરફારો દૂર થશે.':'Sample preview · Use fictional information only. Changes reset when you reload.'}</Text></View>}
   {!!err&&<View accessibilityRole="alert" style={s.error}><Text style={s.errorText}>{t(err)}</Text></View>}
   {!!notice&&<View accessibilityRole="alert" style={s.ok}><Text style={s.label}>{notice.startsWith('loginName:')?w.username+': '+notice.slice(10):notice.startsWith('created:')?w.created+' '+notice.slice(8):t(notice)}</Text></View>}
   {!ready?<Text style={s.muted}>{w.loading}</Text>:restoreFailed?<Panel><Text style={s.muted}>{w.network}</Text><Btn label={w.retry} onPress={()=>setRestoreAttempt(n=>n+1)}/></Panel>:!data?<section className="welcome"><aside className="welcome-art"><img src="/vahivat.png" alt=""/><h1>{lang==='gu'?'વહીવટ':'Vahivat'}</h1><p>{register?w.registerIntro:w.signInIntro}</p></aside><div className="welcome-form"><Title>{register?w.createAccount:w.signIn}</Title>
    {register?<><Field label={w.name} value={ownerName} set={setOwnerName} autoComplete="name" maxLength={80}/>
     <Field label={w.familyName} value={familyName} set={setFamilyName} maxLength={80}/>
     <Field label={w.phone+' ('+w.optional+')'} value={ownerPhone} set={setOwnerPhone} keyboardType="phone-pad" maxLength={20}/>
     <Text style={s.label}>{w.gender}</Text>{options(genders,ownerGender,setOwnerGender)}
     <Field label={w.passwordLabel} value={secret} set={setSecret} secureTextEntry autoComplete="new-password" hint={w.passwordRule} maxLength={128}/>{rememberChoice}
     <Btn label={w.createAccount} tone="primary" disabled={busy} onPress={()=>task(async()=>{
      const account=await api('register','POST',{name:ownerName,family:familyName,password:secret,phone:ownerPhone,gender:ownerGender,rememberDevice});
      offerPasswordSave(account.me.username,secret);setData(account);setUser(account.me.username);setSecret('');setOwnerName('');setFamilyName('');setOwnerPhone('');setOwnerGender('preferNot');setRegister(false);go('dashboard');setNotice('loginName:'+account.me.username);
     })}/>
    </>:<form className="login-fields" autoComplete="on" method="post" onSubmit={e=>{
     e.preventDefault();
     const fields=new FormData(e.currentTarget);
     const username=String(fields.get('username')??''),password=String(fields.get('password')??'');
     void task(async()=>{
      const account=await api('login','POST',{username,password,rememberDevice});
      offerPasswordSave(account.me.username,password);
      setData(account);setSecret('');go('dashboard');
     });
    }}>
     <label>{w.username}<input name="username" autoComplete="username" autoCapitalize="none" value={user} onChange={e=>setUser(e.target.value)} required maxLength={120}/></label>
     <label>{w.passwordLabel}<input type="password" name="password" autoComplete="current-password" value={secret} onChange={e=>setSecret(e.target.value)} required maxLength={128}/></label>
     {rememberChoice}<button type="submit" disabled={busy}>{w.signIn}</button>
    </form>}<Btn label={register?w.backToLogin:w.createAccount} disabled={busy} onPress={()=>{setSecret('');setErr('');setNotice('');setRegister(!register);}}/>
   </div></section>:forced||page==='profile'?<View style={s.auth}><Panel><Title>{w.profile}</Title>
    {[[w.name,data.me.name],[w.username,data.me.username],[w.familyName,data.family],[w.relation,t(data.me.relation)],[w.gender,t(data.me.gender)],[w.phone,data.me.phone||'—']].map(([label,value])=><View key={label} style={s.recordHead}><Text style={s.muted}>{label}</Text><Text style={s.label}>{value}</Text></View>)}
    </Panel><Panel>{!forced&&!passwordOpen?<Btn label={w.password} onPress={()=>setPasswordOpen(true)}/>:<><Title>{w.password}</Title>{forced&&<Text style={s.muted}>{w.changeFirst}</Text>}
    <Field label={w.oldPassword} value={secret} set={setSecret} secureTextEntry autoComplete="current-password" maxLength={128}/>
    <Field label={w.newPassword} value={next} set={setNext} secureTextEntry autoComplete="new-password" maxLength={128} hint={w.passwordRule}/>
    <Btn label={w.save} tone="primary" disabled={busy} onPress={()=>task(async()=>{setData(await api('password','POST',{oldPassword:secret,password:next}));offerPasswordSave(data.me.username,next);setSecret('');setNext('');go('profile');setNotice('saved');})}/>
    {!forced&&<Btn label={w.cancel} disabled={busy} onPress={()=>go('profile')}/>}</>}
   </Panel></View>:<>
   {(page==='dashboard'||page==='transactions')&&<section className="ledger-intro">
    <div><span className="family-label">{data.family}</span><h1>{page==='dashboard'?w.dashboard:w.ledger}</h1></div>
    <div className="ledger-actions"><button onClick={()=>openEntry('income')}>{w.addIncome}</button><button className="solid" onClick={()=>openEntry('expense')}>{w.addExpense}</button></div>
   </section>}
   {page==='dashboard'&&<>
    <section className="overview" aria-label={w.balance}>
     <div className="balance-card"><span>{w.balance}</span><strong>{balance>0?'+':''}{money(balance,lang)}</strong><small>{netLabel(balance)}</small></div>
     <div className="flow-card"><span>{w.income}</span><strong>{money(allIncome,lang)}</strong><div className="meter" aria-hidden="true"><i style={{width:flowShare(allIncome)}}/></div></div>
     <div className="flow-card outgoing"><span>{w.expense}</span><strong>{money(allExpense,lang)}</strong><div className="meter" aria-hidden="true"><i style={{width:flowShare(allExpense)}}/></div></div>
    </section>
    <section className="book"><h2>{w.byMember}</h2><div className="member-grid">
     {listedMembers.map(m=><button className="member-card" key={m.id} onClick={()=>pick(m.id)}>
      <span className="person-line"><span><b>{m.name}</b><small>{m.removedAt?w.formerMember:t(m.relation)}</small></span><span aria-hidden="true">→</span></span>
      <span className="member-figures">{([[w.income,m.income],[w.expense,m.expense],[w.balance,m.income-m.expense]] as const).map(([label,value])=><span key={label}><small>{label}</small><b>{label===w.balance&&value>0?'+':''}{money(value,lang)}</b></span>)}</span>
     </button>)}
    </div></section>
   </>}
   {page==='transactions'&&<section className="book">
    <div className="ledger-filter"><label htmlFor="ledger-member">{w.member}</label><select id="ledger-member" value={member??''} onChange={e=>pick(e.target.value?Number(e.target.value):null)}>
     <option value="">{w.allMembers}</option>{listedMembers.map(m=><option key={m.id} value={m.id}>{m.name}{m.removedAt?' · '+w.formerMember:''}</option>)}</select></div>
    {(data.salaries??[]).filter(s=>member===null||s.memberId===member).map(s=><article className="transaction" key={'salary-'+s.id}><div className="transaction-info"><small>{w.monthlySalary} · {getName(s.memberId)}</small><h3>{s.title}</h3><p>{w.payday}: {s.payday} · {w.nextPayment}: {s.nextDate}</p></div><strong className="entry-amount income">{money(s.amount,lang)}</strong>
     {(main||s.memberId===data.me.id)&&<div className="entry-tools"><button disabled={busy} onClick={()=>task(async()=>{setData(await api('salaries/'+s.id,'DELETE'));setNotice('saved');})}>{w.stopSalary}</button></div>}</article>)}
    {visibleEntries.length===0&&<p>{w.noEntries}</p>}
    {visibleEntries.map(e=><article className="transaction" key={e.id}><div className="transaction-info"><small>{getName(e.memberId)} · {e.date}</small><h3>{e.title}</h3><p>{t(e.category)}{e.place?' · '+e.place:''}</p></div>
     <strong className={'entry-amount '+e.kind}>{e.kind==='income'?'+':'−'}{money(e.amount,lang)}</strong>
     <div className="entry-tools">{data.requests.some(r=>r.entryId===e.id&&r.status==='pending')?<Chip label={w.pending} value="pending"/>:<><button onClick={()=>openEntry(e.kind,e)}>{w.edit}</button><button onClick={()=>promptDelete(e)}>{w.requestDelete}</button></>}</div>
    </article>)}</section>}
   {page==='family'&&<Panel><View style={s.recordHead}><Title>{w.family}</Title>{main&&<Btn label={w.addMember} tone="primary" onPress={()=>{setPerson({name:'',relation:'',relativeId:null,phone:'',gender:'',password:''});go('addMember');}}/>}</View><Text style={s.muted}>{w.graphIntro}</Text>
    {data.members.filter(m=>m.relativeId===null).map(m=>branch(m))}</Panel>}
   {page==='requests'&&<Panel><Title>{w.requests}</Title>{data.requests.length===0&&<Text style={s.muted}>{w.noRequests}</Text>}{data.requests.map(r=>{const entry=data.entries.find(e=>e.id===r.entryId);return <View key={r.id} style={s.record}><View style={s.recordHead}><View><Text style={s.entryTitle}>{r.title}</Text>{entry&&<Text style={s.label}>{getName(entry.memberId)} · {t(entry.kind)} · {money(entry.amount,lang)} · {entry.date}</Text>}<Text style={s.muted}>{r.requester}{r.reason?' · '+r.reason:''}</Text></View><Chip value={r.status} label={t(r.status)}/></View>
    {main&&r.status==='pending'&&<View style={s.row}>{(['approved','rejected'] as const).map(decision=><Btn key={decision} label={decision==='approved'?w.approve:w.reject} tone={decision==='approved'?'warm':'outline'} disabled={busy} onPress={()=>task(async()=>{setData(await api('requests/'+r.id,'POST',{decision}));setNotice('saved');})}/>)}</View>}</View>})}</Panel>}
   {page==='removeMember'&&main&&removing&&<Panel><Title>{w.removeMember} · {removing.name}</Title><Text style={s.muted}>{w.removeExplain}</Text><View style={s.row}>
    <Btn label={w.cancel} disabled={busy} onPress={()=>go('family')}/>
    <Btn label={w.removeMember} tone="warm" disabled={busy} onPress={()=>task(async()=>{setData(await api('members/'+removing.id,'DELETE'));setRemoving(null);go('family');setNotice('removed');})}/>
   </View></Panel>}
   {page==='addMember'&&<Panel><Title>{w.addMember}</Title><Field label={w.name} value={person.name} set={name=>setPerson({...person,name})} maxLength={80}/>
    <label style={{fontSize:16,fontWeight:700,color:ink}}>{w.relation}
     <select value={person.relation} onChange={event=>setPerson({...person,relation:event.target.value})} style={{display:'block',width:'100%',minHeight:46,marginTop:5,padding:'0 10px',border:'1px solid #9db3a6',borderRadius:9,fontSize:17,color:ink,backgroundColor:'#fff'}}>
      <option value="" disabled>{w.chooseRelation}</option>{relations.map(r=><option key={r} value={r}>{t(r)}</option>)}
     </select></label>
    <Text style={s.label}>{w.relative}</Text><View style={s.row}>{data.members.filter(m=>!m.removedAt).map(m=><Btn key={m.id} label={m.name} selected={(person.relativeId??data.me.id)===m.id} onPress={()=>setPerson({...person,relativeId:m.id})}/>)}</View>
    <Field label={children.includes(person.relation)?w.phone+' ('+w.optional+')':w.phone} value={person.phone} set={phone=>setPerson({...person,phone})} keyboardType="phone-pad" maxLength={20} hint={w.phoneHint}/>
    <Text style={s.label}>{w.gender}</Text>{options(genders,person.gender,gender=>setPerson({...person,gender}))}
    {!demo&&<Field label={w.temporaryPassword} value={person.password} set={password=>setPerson({...person,password})} secureTextEntry autoComplete="new-password" maxLength={128} hint={w.temporaryHint}/>}
    <View style={s.row}><Btn tone="primary" label={w.save} disabled={busy} onPress={()=>task(async()=>{const r=await api('members','POST',person);setData(r);setPerson({...person,password:''});go('family');setNotice('created:'+r.newUsername);})}/><Btn label={w.cancel} onPress={()=>{setPerson({...person,password:''});go('family');}}/></View>
   </Panel>}
   {page==='entry'&&<Panel><Title>{edit?w.edit:draft.kind==='income'?w.addIncome:w.addExpense}</Title>
    <Text style={s.muted}>{getName(edit?.memberId??data.me.id)}</Text><Text style={s.label}>{w.type}</Text>{options(['income','expense'],draft.kind,kind=>{if(kind!==draft.kind)setDraft({...draft,kind:kind as Kind,category:''});})}
    <Field label={w.amount} value={draft.amount} set={amount=>setDraft({...draft,amount})} keyboardType="decimal-pad" maxLength={12}/>
    <Field label={w.title} value={draft.title} set={title=>setDraft({...draft,title})} maxLength={120}/>
    <Text style={s.label}>{w.category}</Text>{options(categories[draft.kind],draft.category,category=>setDraft({...draft,category}))}
    {!edit&&data.salaries&&draft.kind==='income'&&draft.category==='salary'&&<label className="remember-device"><input type="checkbox" checked={draft.monthly} onChange={e=>setDraft({...draft,monthly:e.target.checked})}/>{w.monthlySalary}</label>}
    {monthlySalary&&<Text style={s.muted}>{w.salaryHint}</Text>}
    <Field label={draft.kind==='expense'?w.placeExpense:w.placeIncome} value={draft.place} set={place=>setDraft({...draft,place})} maxLength={120}/>
    <label style={{fontSize:16,fontWeight:700,color:ink}}>{monthlySalary?w.firstPayday:w.date.split(' (')[0]}<input type="date" min={monthlySalary?today().slice(0,7)+'-01':undefined} value={draft.date} onChange={event=>setDraft({...draft,date:event.target.value})} style={{display:'block',marginTop:5,minHeight:46,padding:'0 10px',fontSize:17,color:ink,border:'1px solid #9db3a6',borderRadius:9}}/></label>
    <View style={s.row}><Btn label={w.save} tone="primary" disabled={busy} onPress={submitEntry}/><Btn label={w.cancel} onPress={()=>go('transactions')}/></View>
   </Panel>}
   {page==='request'&&target&&<Panel><Title>{w.requestDelete}</Title><Text style={s.entryTitle}>{target.title}</Text><Text style={s.muted}>{w.deleteExplain}</Text><Field label={w.reason} value={reason} set={setReason} maxLength={240} multiline/>
    <View style={s.row}><Btn label={w.sendRequest} tone="warm" disabled={busy} onPress={()=>task(async()=>{setData(await api('entries/'+target.id+'/request','POST',{reason}));go('requests');setNotice('requestSent');})}/><Btn label={w.cancel} onPress={()=>go('transactions')}/></View>
   </Panel>}
   </>}
  </View></ScrollView>
  {androidApp&&data&&!forced&&<nav className="app-dock" aria-label={w.menu}>
   {(['dashboard','transactions','family'] as const).map((n,i)=><button key={n} aria-current={page===n?'page':undefined} onClick={()=>n==='transactions'?pick(null):go(n)}><span aria-hidden="true">{['⌂','⇄','♧'][i]}</span>{w[n]}</button>)}
  </nav>}</View>;
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:bg},scroll:{minHeight:'100%'},header:{backgroundColor:dark},shell:{width:'100%',maxWidth:1140,alignSelf:'center',paddingHorizontal:26},headRow:{minHeight:94,flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',paddingVertical:12},identity:{flexDirection:'row',gap:13,alignItems:'center'},logo:{width:46,height:46,borderRadius:14,backgroundColor:'#beebc9',alignItems:'center',justifyContent:'center'},logoText:{fontSize:27,fontWeight:'800',color:jade},brand:{color:'#fff',fontSize:27,fontWeight:'800'},subbrand:{color:'#b7dbca',fontSize:14},nav:{flexDirection:'row',gap:8,flexWrap:'wrap',paddingBottom:13},content:{paddingTop:28,paddingBottom:52,gap:18},top:{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'space-between',gap:14,paddingVertical:8},hero:{fontSize:40,lineHeight:48,fontWeight:'800',color:ink},kicker:{fontSize:15,fontWeight:'700',color:jade},muted:{fontSize:15,lineHeight:22,color:muted},label:{fontSize:15,fontWeight:'700',color:ink},sectionTitle:{fontSize:24,lineHeight:31,fontWeight:'800',color:ink},panel:{backgroundColor:'#fff',borderColor:line,borderWidth:1,borderRadius:17,padding:18,gap:14},auth:{width:'100%',maxWidth:475,alignSelf:'center',marginTop:22},stats:{flexDirection:'row',flexWrap:'wrap',gap:12},stat:{borderTopColor:'#18706a',borderTopWidth:4,flexGrow:1,flexBasis:220,backgroundColor:'#fff',borderColor:line,borderWidth:1,borderRadius:16,padding:17,gap:6},amount:{fontSize:28,fontWeight:'800',color:jade},row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},btn:{minHeight:46,justifyContent:'center',paddingHorizontal:14,paddingVertical:8,borderWidth:1,borderColor:line,borderRadius:10,backgroundColor:'#fff'},btnText:{fontSize:15,fontWeight:'700',color:jade,textAlign:'center'},primary:{backgroundColor:jade,borderColor:jade},ghost:{backgroundColor:'transparent',borderColor:'#52786a'},selected:{backgroundColor:'#dff4e6',borderColor:'#71a789'},warm:{backgroundColor:'#fff0e9',borderColor:'#eecdc0'},record:{paddingTop:13,paddingBottom:5,borderTopWidth:1,borderTopColor:line,gap:8},recordHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'},memberStats:{flexDirection:'row',flexWrap:'wrap',gap:13},entryTitle:{fontSize:18,fontWeight:'800',color:ink},money:{fontSize:19,fontWeight:'800',color:jade},link:{fontSize:19,fontWeight:'800',color:jade,textDecorationLine:'underline'},chip:{backgroundColor:'#e5f4ea',paddingVertical:5,paddingHorizontal:9,borderRadius:7},field:{gap:5},input:{borderColor:'#9db3a6',borderWidth:1,borderRadius:9,minHeight:46,paddingVertical:9,paddingHorizontal:12,fontSize:17,color:ink,backgroundColor:'#fff'},branch:{marginTop:9,marginLeft:2,paddingLeft:7,borderLeftWidth:2,borderColor:'#b4d8c5',alignSelf:'stretch'},node:{padding:10,backgroundColor:'#edf7ef',borderRadius:8,alignSelf:'flex-start',minHeight:45},error:{padding:12,borderRadius:8,backgroundColor:'#fbe7e0'},errorText:{fontSize:16,color:'#772819'},ok:{padding:12,borderRadius:8,backgroundColor:'#dff4e6'},
});
