const origin='http://localhost:3000', base=origin+'/api'
let cookie
const call=async(p,m='GET',b)=>{const r=await fetch(base+p,{method:m,headers:{origin,'content-type':'application/json',cookie},body:b?JSON.stringify(b):undefined});const t=await r.text();let d;try{d=JSON.parse(t)}catch{d=t};if(!r.ok)throw new Error(m+' '+p+' '+r.status+' '+t);return d}
const r=await fetch(base+'/session',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({tenant:'titech',company:'demo',email:'admin@example.com',password:'correct-horse-battery-1'})})
cookie=r.headers.get('set-cookie').split(';')[0]
const dep=await call('/departments','POST',{name:'Engineering'}); const dep2=await call('/departments','POST',{name:'People & Culture'}).catch(()=>null)
const mk=async(f,l,t,mgr)=>(await call('/employees','POST',{first_name:f,last_name:l,work_email:`${f}.${l}@demo.test`.toLowerCase(),job_title:t,hire_date:'2023-05-15',department_id:dep.id,status:'active',manager_id:mgr??null})).id
const boss=await mk('Elena','Rossi','Head of Engineering')
const e1=await mk('Marco','Bianchi','Developer',boss), e2=await mk('Arta','Hoxha','QA Engineer',boss)
const rec=(k,d)=>call('/records/'+k,'POST',d)
const lt=await rec('leave_type',{name:'Annual leave',category:'annual',paid:true,annual_days:22,accrual:'monthly',carry_forward_max:5})
await rec('leave_type',{name:'Sick leave',category:'sick',paid:true,annual_days:10,accrual:'annual'})
await call('/actions/accrue-leave','POST',{year:new Date().getFullYear()})
await rec('holiday',{name:'Christmas Day',date:'2026-12-25',country:'IT'})
await rec('employee_detail',{employee:e1,birth_date:'1990-12-14',phone:'+39 333 1234567',nationality:'Italian'})
await rec('job_opening',{title:'Backend Engineer',department:'Engineering',employment_type:'full_time',openings:2,description:'Build APIs'})
const cand=await rec('candidate',{name:'Sara Leka',email:'sara@example.test',source:'referral',consent:true})
const op=(await call('/records/job_opening')).items[0]
await rec('application',{candidate:cand.id,opening:op.id,applied_on:'2026-12-01'})
await rec('salary_component',{name:'Meal allowance',type:'allowance',calculation:'fixed',amount:100})
const st=await rec('salary_structure',{name:'Standard IT',country:'IT',currency:'EUR',components:'Meal allowance'})
await rec('compensation',{employee:e1,structure:st.id,base_salary:3200,effective_from:'2026-01-01'})
await rec('compensation',{employee:e2,structure:st.id,base_salary:2900,effective_from:'2026-01-01'})
await rec('payroll_period',{name:'November 2026',starts_on:'2026-11-01',ends_on:'2026-11-30',country:'IT'})
await rec('asset',{tag:'LT-001',name:'MacBook Pro 14',type:'computer',serial:'C02XX1'})
await rec('course',{title:'Information security basics',category:'Compliance',duration_hours:2})
await rec('expense_category',{name:'Travel',gl_code:'6410',receipt_required:true})
console.log('seeded',{boss,e1,e2})
