// Reproducible harness: fail the run if any suite fails, keep evidence from every run.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const at=new Date().toISOString();
const id=at.replace(/[:.]/g,'-');
const evidence=join(root,'tests','evidence');
mkdirSync(evidence,{recursive:true});
const commands=[['logic',['--test','--test-reporter=tap','tests.mjs','dashboard-tests.mjs','tests/sang-delivery.test.mjs','tests/sang-returns-incidents.test.mjs','tests/sang-integration.test.mjs']]];
if(process.argv.includes('--browser'))commands.push(['browser',['tests/browser-smoke.mjs']]);
const results=[];
for(const [suite,args] of commands){
  const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:120000});
  const output=(result.stdout||'')+(result.stderr||'')+(result.error?String(result.error):'');
  writeFileSync(join(evidence,`${id}-${suite}.log`),output);
  process.stdout.write(output);
  results.push({suite,status:result.status===0?'PASS':'FAIL',exitCode:result.status,log:`${id}-${suite}.log`});
}
const report={at,results,limitations:['Backend HTTP, PostgreSQL migration, actual Hiếu/Hùng services and concurrent database writes are not covered by this browser-only repository.']};
writeFileSync(join(evidence,`${id}-summary.json`),JSON.stringify(report,null,2));
writeFileSync(join(evidence,'latest-summary.json'),JSON.stringify(report,null,2));
process.exitCode=results.every(r=>r.status==='PASS')?0:1;
