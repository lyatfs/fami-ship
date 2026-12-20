"""Download the pinned TFVN inference artifacts only; run from backend/."""
import json,urllib.request,hashlib
from pathlib import Path
REV='cb736b2dd3a7732efcb27418736cf4b10e52d9b2'
ROOT=Path('.runtime/tfvn/model')
files=['onnx/config.json','onnx/tokenizer.json','onnx/guard.json','onnx/output_vocab.txt','onnx/encoder.int8.onnx','onnx/decoder.int8.onnx','LICENSE']
manifest={'repo':'tfvn/TTS-standardlization','revision':REV,'files':[]}
for name in files:
    target=ROOT/name;target.parent.mkdir(parents=True,exist_ok=True)
    url=f'https://huggingface.co/tfvn/TTS-standardlization/resolve/{REV}/{name}'
    if not target.exists():
        temporary=target.with_name(target.name+'.download')
        with urllib.request.urlopen(url,timeout=60) as response,temporary.open('wb') as output:
            while chunk:=response.read(1024*1024):output.write(chunk)
        temporary.replace(target)
    content=target.read_bytes()
    manifest['files'].append({'name':name,'bytes':len(content),'sha256':hashlib.sha256(content).hexdigest()})
    print(name,len(content))
(ROOT/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
