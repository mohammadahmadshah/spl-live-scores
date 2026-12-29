"""Read the score bar every 4 s, then keep only changes that cricket allows. usage: read.py name quality"""
import cv2,re,subprocess,sys,json,numpy as np,pytesseract
from multiprocessing.pool import ThreadPool
name,q=sys.argv[1],sys.argv[2]; EVERY=4
src=f'/mnt/user-data/uploads/Captures/spl-clips/bar_{name}.mkv'; f=src
if q!='full':
    h={'720':1280,'480':854}[q]; f=f'/tmp/{name}_{q}.mp4'
    # shrink to stream size and compress hard, as a streaming site would
    subprocess.run(['ffmpeg','-v','error','-y','-i',src,'-vf',f'fps=30,scale={h}:-2','-c:v','libx264','-preset','veryfast','-crf','33','-an',f],check=True)
p=subprocess.run(['ffmpeg','-v','error','-i',f,'-vf',f'fps=1/{EVERY},scale=1920:200:flags=lanczos','-f','rawvideo','-pix_fmt','gray','-'],capture_output=True).stdout
fr=np.frombuffer(p,np.uint8).reshape(-1,200,1920)
def ocr(img,wl,s=3):
    im=cv2.resize(img,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC)
    _,im=cv2.threshold(im,0,255,cv2.THRESH_BINARY_INV|cv2.THRESH_OTSU)
    im=cv2.copyMakeBorder(im,20,20,20,20,cv2.BORDER_CONSTANT,value=255)
    return pytesseract.image_to_string(im,config=f'--psm 7 -c tessedit_char_whitelist="{wl}"').strip()
def one(g):
    a=ocr(g[12:62,850:1070],'0123456789/',2); m=re.fullmatch(r'(\d{1,3})/(\d{1,2})',a)
    if not m: return None
    b=re.search(r'(\d{1,2})\.([0-5])$',ocr(g[70:98,885:1035],'OVERS0123456789. '))
    c=re.search(r'(\d{1,2}\.\d\d)$',ocr(g[101:124,1310:1625],'RUNATE0123456789. '))
    return [int(m[1]),int(m[2]),int(b[1])*6+int(b[2]) if b else None,float(c[1]) if c else None]
with ThreadPool(2) as pool: R=pool.map(one,fr)
json.dump(R,open(f'r_{name}_{q}.json','w'))
bar=[r for r in R if r]; full=[r for r in bar if r[2] is not None and r[3] is not None]
ok=[r for r in full if r[2]==0 or abs(r[0]*6/r[2]-r[3])<0.02]
print(name,q,'frames',len(R),'score read',len(bar),'all three read',len(full),'agree with run rate',len(ok),flush=True)
