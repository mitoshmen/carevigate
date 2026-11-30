# SPDX-License-Identifier: MIT
"""Restore our own fused YOLOX ONNX for offline fine-tuning, with numerical parity.

Fused convolution biases are placed in frozen BatchNorm affine parameters. BatchNorm
must remain in eval mode while training. No untrusted pickle checkpoint is loaded.
"""
import hashlib,json,math
from pathlib import Path
import numpy as np
import torch
from .model import create

def module_path(name):
    result=[]
    for token in name.strip('/').split('/')[:-1]:
        parts=token.split('.')
        overlap=0
        if len(parts)>1:
            for n in range(1,min(len(result),len(parts))+1):
                if result[-n:]==parts[:n]:overlap=n
        result.extend(parts[overlap:])
    return '.'.join(result)

def restore(folder,classes=5):
    import onnx
    import onnxruntime as ort
    ort.disable_telemetry_events()
    folder=Path(folder);meta=json.loads((folder/'research.json').read_text());file=folder/'research.onnx'
    if hashlib.file_digest(file.open('rb'),'sha256').hexdigest()!=meta['sha256']:raise ValueError('model digest mismatch')
    if meta['architecture']!='yolox-nano-restorations-v1' or len(meta['classes'])!=classes:raise ValueError('unsupported model')
    graph=onnx.load(str(file));initial={v.name:onnx.numpy_helper.to_array(v).copy() for v in graph.graph.initializer};model=create(classes);model.eval();seen=set()
    with torch.no_grad():
        for node in graph.graph.node:
            if node.op_type!='Conv':continue
            name=module_path(node.name);conv=model.get_submodule(name)
            if not isinstance(conv,torch.nn.Conv2d) or name in seen:raise ValueError('unexpected convolution mapping')
            seen.add(name);conv.weight.copy_(torch.from_numpy(initial[node.input[1]]))
            bias=initial[node.input[2]] if len(node.input)>2 else np.zeros(conv.out_channels,dtype=np.float32)
            if conv.bias is not None:conv.bias.copy_(torch.from_numpy(bias))
            else:
                bn=model.get_submodule(name.rsplit('.',1)[0]+'.bn')
                if not isinstance(bn,torch.nn.BatchNorm2d):raise ValueError('missing normalization')
                bn.running_mean.zero_();bn.running_var.fill_(1);bn.weight.fill_(math.sqrt(1+bn.eps));bn.bias.copy_(torch.from_numpy(bias));bn.weight.requires_grad_(False);bn.bias.requires_grad_(False)
        expected={n for n,m in model.named_modules() if isinstance(m,torch.nn.Conv2d)}
        if seen!=expected:raise ValueError('incomplete convolution mapping')
    opts=ort.SessionOptions();opts.intra_op_num_threads=1;opts.inter_op_num_threads=1
    session=ort.InferenceSession(str(file),sess_options=opts,providers=['CPUExecutionProvider']);worst=0
    rng=np.random.default_rng(20261130)
    with torch.inference_mode():
        for a in [np.zeros((1,3,320,320),dtype=np.float32),rng.uniform(0,255,(1,3,320,320)).astype(np.float32)]:
            actual=model(torch.from_numpy(a)).numpy();expected=session.run(None,{'image':a})[0]
            if not np.allclose(actual,expected,rtol=.001,atol=.002):raise ValueError('restoration parity failed')
            worst=max(worst,float(np.max(np.abs(actual-expected))))
    return model,meta,{'convolutions':len(seen),'parity_inputs':2,'max_absolute_error':worst,'batchnorm_frozen':True}

def freeze_normalization(model):
    for m in model.modules():
        if isinstance(m,torch.nn.BatchNorm2d):m.eval()
