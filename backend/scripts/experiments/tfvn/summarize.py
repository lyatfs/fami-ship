"""Report paired accuracy and latency; run from backend/."""
import json,statistics,math
from pathlib import Path
source=Path('.runtime/tfvn/results.json')
d=json.loads(source.read_text(encoding='utf-8'));rows=d['rows']
def p95(values):return sorted(values)[math.ceil(len(values)*.95)-1] if values else None
def summary(rs):
    times=[r['totalMs'] for r in rs];checks=[c for r in rs for c in r['checks']]
    return {'calls':len(rs),'allPass':sum(r['allPass'] for r in rs),'fieldsPass':sum(c['pass'] for c in checks),'fieldsTotal':len(checks),'errors':sum(bool(r['error']) for r in rs),'medianMs':round(statistics.median(times),1),'meanMs':round(statistics.mean(times),1),'p95Ms':round(p95(times),1)}
result={arm:summary([r for r in rows if r['arm']==arm]) for arm in ['baseline','combined'] if any(r['arm']==arm for r in rows)}
base={r['id']:r for r in rows if r['arm']=='baseline'};combined={r['id']:r for r in rows if r['arm']=='combined'}
pairs=base.keys()&combined.keys();deltas=[combined[i]['totalMs']-base[i]['totalMs'] for i in pairs]
result['uniqueCases']={arm:summary([r for r in rows if r['arm']==arm and not r['id'].endswith('-repeat')]) for arm in ['baseline','combined']}
result['paired']={'n':len(pairs),'improved':[i for i in sorted(pairs) if combined[i]['allPass'] and not base[i]['allPass']],'regressed':[i for i in sorted(pairs) if base[i]['allPass'] and not combined[i]['allPass']],'meanDeltaMs':round(statistics.mean(deltas),1) if deltas else None}
local=[r['tfvn']['ms'] for r in combined.values() if r['tfvn']]
result['tfvn']={'medianMs':round(statistics.median(local),1) if local else None,'p95Ms':p95(local),'rejectedNumericChanges':[r['id'] for r in combined.values() if r['tfvn'] and not r['tfvn']['numbersPreserved']]}
result['byField']={arm:{field:{'pass':sum(c['pass'] for r in rows if r['arm']==arm for c in r['checks'] if c['field']==field),'total':sum(1 for r in rows if r['arm']==arm for c in r['checks'] if c['field']==field)} for field in sorted({c['field'] for r in rows for c in r['checks']})} for arm in ['baseline','combined']}
print(json.dumps(result,ensure_ascii=False,indent=2))
Path('.runtime/tfvn/summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
