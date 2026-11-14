# SPDX-License-Identifier: MIT
"""NumPy-only postprocessing, with per-class suppression for trained classes."""
import numpy as np


def decode(raw,size,confidence=.35,nms=.45,limit=30):
    if raw.ndim!=3 or raw.shape[0]!=1 or not 6<=raw.shape[2]<=25:raise ValueError('unexpected YOLOX output')
    predictions=raw[0];labels=np.argmax(predictions[:,5:],axis=1);scores=predictions[:,4]*np.max(predictions[:,5:],axis=1)
    valid=np.isfinite(predictions).all(axis=1)&(scores>=confidence)&(predictions[:,2]>0)&(predictions[:,3]>0)
    rows=predictions[valid];scores=scores[valid];labels=labels[valid]
    boxes=np.column_stack((rows[:,0]-rows[:,2]/2,rows[:,1]-rows[:,3]/2,rows[:,0]+rows[:,2]/2,rows[:,1]+rows[:,3]/2))/size
    boxes=np.clip(boxes,0,1);order=np.argsort(-scores,kind='stable');keep=[]
    while order.size and len(keep)<limit:
        i=int(order[0]);order=order[1:]
        if boxes[i,2]<=boxes[i,0] or boxes[i,3]<=boxes[i,1]:continue
        keep.append(i)
        if not order.size:break
        left=np.maximum(boxes[i,:2],boxes[order,:2]);right=np.minimum(boxes[i,2:],boxes[order,2:])
        overlap=np.prod(np.maximum(0,right-left),axis=1)
        a=np.prod(boxes[i,2:]-boxes[i,:2]);b=np.prod(boxes[order,2:]-boxes[order,:2],axis=1)
        iou=overlap/np.maximum(a+b-overlap,1e-9);order=order[(labels[order]!=labels[i])|(iou<=nms)]
    return [{'class':int(labels[i]),'box':boxes[i].tolist(),'score':float(scores[i])} for i in keep]
