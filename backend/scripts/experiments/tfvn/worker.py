"""Persistent CPU ONNX evaluator. Beam search adapted from TFVN eval_int8_test.py (MIT)."""
import sys,json,time,re
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from guard import guard
sys.stdin.reconfigure(encoding='utf-8');sys.stdout.reconfigure(encoding='utf-8')
started=time.perf_counter()
d=Path(sys.argv[1]);so=ort.SessionOptions();so.intra_op_num_threads=2;so.inter_op_num_threads=1
enc=ort.InferenceSession(str(d/'encoder.int8.onnx'),so,providers=['CPUExecutionProvider'])
dec=ort.InferenceSession(str(d/'decoder.int8.onnx'),so,providers=['CPUExecutionProvider'])
tok=Tokenizer.from_file(str(d/'tokenizer.json'))
g=json.loads((d/'guard.json').read_text());vocab=set((d/'output_vocab.txt').read_text(encoding='utf-8').splitlines())
al=(g['align_max_in'],g['align_max_out'],g.get('align_one_to_one',False)) if g.get('align_max_in') else None
print(json.dumps({'ready':True,'loadMs':round((time.perf_counter()-started)*1000),'guard':g}),flush=True)
def normalize(text):
    ids=tok.encode(text,add_special_tokens=False).ids
    if len(ids)>190:return {'text':text,'skipped':'TOKEN_LIMIT','tokens':len(ids)}
    src=np.array([[1]+ids+[2]],dtype=np.int64);mem=enc.run(None,{'src_ids':src})[0]
    beams=[([1],0.0)];done=[];beam=g.get('beam',4)
    for _ in range(min(192,len(ids)+2+24)-1):
        cand=[]
        for seq,score in beams:
            logits=dec.run(None,{'tgt_ids':np.array([seq],dtype=np.int64),'memory':mem,'src_ids':src})[0]
            row=logits.reshape(-1,logits.shape[-1])[-1].astype(np.float64)
            row-=row.max();row-=np.log(np.exp(row).sum())
            for t in np.argsort(-row)[:beam]:cand.append((seq+[int(t)],score+float(row[t])))
        cand.sort(key=lambda x:-x[1]);beams=[]
        for seq,score in cand:
            if seq[-1]==2:done.append((seq,score/(((5+len(seq))/6)**g.get('alpha',0.6))))
            else:beams.append((seq,score))
            if len(beams)==beam:break
        if len(done)>=beam or not beams:break
    if not done:done=[(s,sc/(((5+len(s))/6)**g.get('alpha',0.6))) for s,sc in beams]
    best=max(done,key=lambda x:x[1])[0]
    raw=tok.decode([t for t in best if t not in (0,1,2)])
    out=guard(text,raw,vocab,g['max_edit'],g['word_repair'],al,g.get('retone',False))
    return {'text':out,'raw':raw,'tokens':len(ids)}
for line in sys.stdin:
    try:
        q=json.loads(line);t=time.perf_counter()
        # References are private identifiers, not Vietnamese. Keep them out of the language model.
        source=re.sub(r'\[TEL_[a-f0-9-]+\]','số điện thoại',q['text'])
        result=normalize(source);result['ms']=round((time.perf_counter()-t)*1000,2)
        result['source']=source
        result['numbersPreserved']=re.findall(r'\d+',source)==re.findall(r'\d+',result['text'])
        print(json.dumps(result,ensure_ascii=False),flush=True)
    except Exception as e:print(json.dumps({'error':type(e).__name__+': '+str(e)}),flush=True)
