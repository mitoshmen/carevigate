"""Export the dated product review to a readable Russian PDF without third-party services."""
from pathlib import Path
from html import escape
import re
from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,Table,TableStyle,KeepTogether
from reportlab.lib.styles import getSampleStyleSheet,ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib import colors
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'docs/CAREVIGATE-PRODUCT-REVIEW-2026-11-27-RU.md'
OUT=ROOT/'docs/presentation/carevigate/Carevigate-анализ.pdf'
pdfmetrics.registerFont(TTFont('CV','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'));pdfmetrics.registerFont(TTFont('CV-Bold','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'));pdfmetrics.registerFontFamily('CV',normal='CV',bold='CV-Bold')
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='CVBody',fontName='CV',fontSize=9,leading=14,textColor=colors.HexColor('#23364E'),spaceAfter=8))
styles.add(ParagraphStyle(name='CVH1',fontName='CV-Bold',fontSize=21,leading=27,spaceAfter=18,textColor=colors.HexColor('#123963')))
styles.add(ParagraphStyle(name='CVH2',fontName='CV-Bold',fontSize=14,leading=20,spaceBefore=15,spaceAfter=9,textColor=colors.HexColor('#176CDD')))
styles.add(ParagraphStyle(name='CVCell',fontName='CV',fontSize=8,leading=11,spaceAfter=0))
def fmt(t):
 parts=escape(t).split('**');return ''.join(('<b>'+p+'</b>' if i%2 else p) for i,p in enumerate(parts))
story=[];lines=SOURCE.read_text().splitlines();i=0
while i<len(lines):
 l=lines[i].strip()
 if not l:i+=1;continue
 if l.startswith('|'):
  rows=[]
  while i<len(lines) and lines[i].strip().startswith('|'):
   raw=lines[i].strip().strip('|').split('|');i+=1
   if all(re.fullmatch(r'[:\-\s]+',c) for c in raw):continue
   rows.append([Paragraph(fmt(c.strip()),styles['CVCell']) for c in raw])
  n=len(rows[0]);widths=[115,400] if n==2 else [45,194,276]
  t=Table(rows,colWidths=widths,repeatRows=1,hAlign='LEFT');t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#E2ECFA')),('VALIGN',(0,0),(-1,-1),'TOP'),('GRID',(0,0),(-1,-1),.4,colors.HexColor('#CAD4E4')),('TOPPADDING',(0,0),(-1,-1),7),('BOTTOMPADDING',(0,0),(-1,-1),7)]));story.extend([t,Spacer(1,10)]);continue
 if l.startswith('# '):story.append(Paragraph(fmt(l[2:]),styles['CVH1']))
 elif l.startswith('## '):story.append(Paragraph(fmt(l[3:]),styles['CVH2']))
 else:story.append(Paragraph(fmt(l),styles['CVBody']))
 i+=1
def footer(c,d):
 c.setFont('CV',8);c.setFillColor(colors.HexColor('#53667E'));c.drawString(40,24,'Carevigate · анализ продукта · 27 ноября 2026');c.drawRightString(555,24,str(d.page))
SimpleDocTemplate(str(OUT),pagesize=(595,842),leftMargin=40,rightMargin=40,topMargin=38,bottomMargin=42,title='Carevigate — анализ продукта и план запуска').build(story,onFirstPage=footer,onLaterPages=footer)
print(OUT)
