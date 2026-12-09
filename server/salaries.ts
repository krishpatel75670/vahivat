import type { DatabaseSync } from 'node:sqlite';

export const indiaDate = () => new Intl.DateTimeFormat('en-CA', {
 timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());

export function initSalaries(db:DatabaseSync){
 db.exec(`
 CREATE TABLE IF NOT EXISTS salaries(
  id INTEGER PRIMARY KEY, memberId INTEGER NOT NULL REFERENCES members,
  title TEXT NOT NULL, place TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
  payday INTEGER NOT NULL CHECK(payday BETWEEN 1 AND 31), nextDate TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
 );
 CREATE UNIQUE INDEX IF NOT EXISTS active_salary_title ON salaries(memberId,title) WHERE active=1;
 CREATE INDEX IF NOT EXISTS salaries_due ON salaries(nextDate) WHERE active=1;
 `);
}

export function nextPayday(date:string, payday:number){
 const [year,month]=date.split('-').map(Number);
 const last=new Date(Date.UTC(year,month+1,0));
 last.setUTCDate(Math.min(payday,last.getUTCDate()));
 return last.toISOString().slice(0,10);
}

// Advancing nextDate and posting income commit together, including on catch-up.
export function postSalaries(db:DatabaseSync,today=indiaDate()){
 if(!db.prepare('SELECT 1 FROM salaries WHERE active=1 AND nextDate<=? LIMIT 1').get(today))return;
 db.exec('BEGIN IMMEDIATE');
 try{
  const due=db.prepare('SELECT * FROM salaries WHERE active=1 AND nextDate<=?').all(today);
  const add=db.prepare("INSERT INTO entries(memberId,kind,category,title,place,amount,date) VALUES(?,'income','salary',?,?,?,?)");
  const advance=db.prepare('UPDATE salaries SET nextDate=? WHERE id=?');
  for(const s of due){
   let date=String(s.nextDate);
   while(date<=today){
    add.run(s.memberId,s.title,s.place,s.amount,date);
    date=nextPayday(date,Number(s.payday));
   }
   advance.run(date,s.id);
  }
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}
