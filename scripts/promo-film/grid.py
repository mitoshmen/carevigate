import sys,glob,os
from PIL import Image,ImageDraw
d,out,cols,w=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);fs=sorted(glob.glob(d+'/*.jpg')) if os.path.isdir(d) else sorted(sum([glob.glob(x) for x in d.split(',')],[]));h=int(w*804/1920)
s=Image.new('RGB',(cols*w,((len(fs)+cols-1)//cols)*h))
for i,f in enumerate(fs):
    im=Image.open(f).resize((w,h),Image.LANCZOS);ImageDraw.Draw(im).text((6,4),os.path.basename(f)[:-4],fill=(255,230,0));s.paste(im,((i%cols)*w,(i//cols)*h))
s.save(out,quality=90);print(s.size)
