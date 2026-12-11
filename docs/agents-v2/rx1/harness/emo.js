const fs=require('fs');
let src=fs.readFileSync(process.env.HOME+'/Desktop/ally/ally-platform-rx1/ally-be/src/chatbot/engine/looks-emotional.ts','utf8');
src=src.replace(/export const looksEmotional[^\n]*/,'').replace('const EMOTIONAL','EMOTIONAL');
let EMOTIONAL; eval(src);
const cases=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out={}; for(const c of cases) out[c.id]=EMOTIONAL.test(c.message);
fs.writeFileSync(process.argv[3],JSON.stringify(out));
