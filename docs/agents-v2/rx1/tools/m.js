const AADHAAR = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PHONE = /(?:\+?\d[\d\s().-]{8,}\d)/g;
for (const t of ["my DOB 12/03/1958, phone 9822012345","phone 98220 12345","+91 98220 12345","919822012345","call me on 9822 0123 45","Kamla Devi, 9822012345"]) {
  let o = t.replace(AADHAAR,'[id number]'); o = o.replace(PHONE, m => {const d=m.replace(/\D/g,''); return d.length>=10&&d.length<=13?'[phone]':m}); console.log(JSON.stringify(t),'->',o);
}
