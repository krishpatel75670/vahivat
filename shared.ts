export const relations=['father','mother','husband','wife','son','daughter','sonsWife','daughtersHusband','brother','sister','grandfather','grandmother','grandson','granddaughter','other'] as const;
export const children=['son','daughter','grandson','granddaughter'];
export const genders=['female','male','other','preferNot'] as const;
export const categories={income:['salary','business','pension','rent','interest','gift','other'],expense:['food','groceries','transport','bills','health','education','shopping','emi','other']} as const;
export type Kind=keyof typeof categories;
export interface Member { removedAt?:number|null; id:number; name:string; username:string; relation:string; relativeId:number|null; gender:string; role:string; income:number; expense:number; }
export interface Entry { id:number; memberId:number; kind:Kind; title:string; category:string; amount:number; place:string; date:string; }
export interface Removal { id:number; entryId:number; reason:string; title:string; requester:string; status:'pending'|'approved'|'rejected'; }
export interface Salary { id:number; memberId:number; title:string; amount:number; payday:number; nextDate:string; }
export interface Snapshot { salaries?:Salary[]; me:Member & {phone?:string}; family:string; members:Member[]; entries:Entry[]; requests:Removal[]; passwordRequired:boolean; }
