# SPDX-License-Identifier: GPL-3.0-only
"""Local inference of the project's own, from-scratch tooth-region model."""
import base64
import hashlib
import io
import json
import threading
from pathlib import Path

ROOT=Path(__file__).resolve().parent
_session=None
_manifest=None
_lock=threading.Lock()

def available():
    import importlib.util
    return (ROOT/'tooth-mask.onnx').is_file() and (ROOT/'tooth-mask.json').is_file() and importlib.util.find_spec('onnxruntime') is not None

def loaded():return _session is not None

def session():
    global _session,_manifest
    if _session is None:
        import onnxruntime as ort
        ort.disable_telemetry_events()
        manifest=json.loads((ROOT/'tooth-mask.json').read_text())
        if manifest.get('license')!='GPL-3.0-only' or manifest.get('image_license')!='CC-BY-4.0':raise ValueError('model_license_metadata_invalid')
        file=ROOT/'tooth-mask.onnx'
        if hashlib.sha256(file.read_bytes()).hexdigest()!=manifest['sha256']:raise ValueError('model_checksum_mismatch')
        options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
        options.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED
        _session=ort.InferenceSession(str(file),sess_options=options,providers=['CPUExecutionProvider']);_manifest=manifest
    return _session,_manifest

def predict(image):
    import numpy as np
    from PIL import Image
    with _lock:
        model,manifest=session();height,width=manifest['input'][2:]
        gray=np.asarray(image.convert('L').resize((width,height),Image.Resampling.BILINEAR),dtype=np.float32)/255.
        tensor=np.ascontiguousarray(gray[None,None])
        if float(gray.std())<.02:
            scores=np.zeros((height,width),dtype=np.float32)
        else:
            output=model.run(None,{model.get_inputs()[0].name:tensor})[0]
            if output.shape!=(1,1,height,width) or not np.isfinite(output).all():raise ValueError('invalid_mask_output')
            scores=output[0,0]
        mask=scores>manifest['threshold'];fraction=float(mask.mean());usable=.001<fraction<.7
        if not usable:mask[:]=False
        rgba=np.zeros((height,width,4),dtype=np.uint8);rgba[mask]=(57,185,255,115)
        overlay=Image.fromarray(rgba);buf=io.BytesIO();overlay.save(buf,format='PNG')
    return {'engine':'tooth_mask','kind':'panoramic','model':'Dental X AI ToothMask v1',
            'maskBase64':base64.b64encode(buf.getvalue()).decode('ascii'),'maskAvailable':usable,
            'maskWidth':width,'maskHeight':height,'width':image.width,'height':image.height,
            'method':'ToothMask v1 · автоматическая маска зубных областей',
            'limitations':'Экспериментальная сегментация панорамного рентгена. Модель выделяет похожие на зубы области, может ошибаться и пропускать их. Это не подсчёт зубов, не распознавание заболеваний и не диагноз. Пригодность для клинических решений не подтверждена.'}
