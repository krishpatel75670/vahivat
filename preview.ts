import type {Snapshot} from './shared';
const sample:Snapshot={
 family:'Patel Family · Sample',passwordRequired:false,
 me:{id:1,name:'Mira Patel',username:'mira-patel',relation:'main',relativeId:null,gender:'female',role:'main',income:0,expense:0},
 members:[
  {id:1,name:'Mira Patel',username:'mira-patel',relation:'main',relativeId:null,gender:'female',role:'main',income:0,expense:0},
  {id:2,name:'Asha Patel',username:'mira-patel.asha-patel',relation:'daughter',relativeId:1,gender:'female',role:'member',income:0,expense:0},
  {id:3,name:'Raj Patel',username:'mira-patel.raj-patel',relation:'husband',relativeId:1,gender:'male',role:'member',income:0,expense:0},
 ],
 entries:[
  {id:4,memberId:2,kind:'expense',title:'Course books',category:'education',amount:235000,place:'Bookstore',date:'2026-12-07'},
  {id:3,memberId:2,kind:'income',title:'Festival gift',category:'gift',amount:200000,place:'',date:'2026-12-06'},
  {id:2,memberId:1,kind:'expense',title:'Home loan installment',category:'emi',amount:1800000,place:'Home loan',date:'2026-12-05'},
  {id:1,memberId:1,kind:'income',title:'December salary',category:'salary',amount:6000000,place:'',date:'2026-12-01'},
 ],
 requests:[{id:5,entryId:4,title:'Course books',reason:'Duplicate entry',requester:'Asha Patel',status:'pending'}]
};
let n=10;
function view(){
 for(const m of sample.members){
  const rows=sample.entries.filter(e=>e.memberId===m.id);
  m.income=rows.filter(e=>e.kind==='income').reduce((a,e)=>a+e.amount,0);
  m.expense=rows.filter(e=>e.kind==='expense').reduce((a,e)=>a+e.amount,0);
 }
 return JSON.parse(JSON.stringify(sample));
}
export async function previewApi(path:string,method:string,b:any){
 if(path==='state'||path==='login')return view();
 if(path==='logout'||path==='password')return view();
 const removal=path.match(/^members\/(\d+)$/);
 if(removal&&method==='DELETE'){
  const member=sample.members.find(m=>m.id===Number(removal[1])&&!m.removedAt);
  if(!member)throw Error('notFound');
  if(member.role==='main')throw Error('denied');
  member.removedAt=Date.now();
  return view();
 }
 if(path==='members'){
  if(!b.name?.trim()||!b.relation||!b.gender)throw Error('invalid');
  const newUsername='mira-patel.'+b.name.trim().toLowerCase().replace(/\s+/g,'-');
  sample.members.push({id:n++,name:b.name,username:newUsername,relation:b.relation,relativeId:b.relativeId||1,gender:b.gender,role:'member',income:0,expense:0});
  return {...view(),newUsername};
 }
 if(path==='entries'){
  if(!b.title?.trim()||!b.category||!b.date)throw Error('invalid');
  sample.entries.unshift({...b,id:n++,memberId:1});return view();
 }
 const entry=path.match(/^entries\/(\d+)(\/request)?$/);
 if(entry){
  const e=sample.entries.find(x=>x.id===Number(entry[1]));if(!e)throw Error('notFound');
  if(entry[2]){if(!sample.requests.some(r=>r.status==='pending'&&r.entryId===e.id))sample.requests.unshift({id:n++,entryId:e.id,title:e.title,reason:b.reason,requester:sample.me.name,status:'pending'});}
  else if(method==='PATCH'){if(!b.title?.trim()||!b.category||!b.date)throw Error('invalid');Object.assign(e,b);}
  return view();
 }
 const review=path.match(/^requests\/(\d+)$/);
 if(review){const r=sample.requests.find(x=>x.id===Number(review[1]));if(!r)throw Error('notFound');if(r.status!=='pending')throw Error('alreadyReviewed');r.status=b.decision;if(r.status==='approved')sample.entries=sample.entries.filter(e=>e.id!==r.entryId);return view();}
 throw Error('notFound');
}
