import fs from 'node:fs';
const checks=JSON.parse(fs.readFileSync('store-readiness.json','utf8'));
const missing=Object.entries(checks).filter(([key,value])=>key!=='status'&&value!==true).map(([key])=>key);
if(missing.length){console.error('Store submission is NOT ready. Complete and verify: '+missing.join(', '));process.exitCode=1;}
else console.log('Manual readiness declarations completed. Store approval and signed artifacts still require verification.');
