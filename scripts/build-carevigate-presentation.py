"""Current Carevigate deck: editable PPTX and matching vector PDF, no private patient records."""
from pathlib import Path
from textwrap import wrap
from pptx import Presentation
from pptx.util import Inches,Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from PIL import Image
import shutil
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/presentation/carevigate';OUT.mkdir(parents=True,exist_ok=True)
SCREEN=OUT/'screens'
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
pdfmetrics.registerFont(TTFont('CV',FONT));pdfmetrics.registerFont(TTFont('CVB',BOLD))
prs=Presentation();prs.slide_width=Inches(13.333);prs.slide_height=Inches(7.5)
pdf=canvas.Canvas(str(OUT/'Carevigate-презентация.pdf'),pagesize=(960,540));pdf.setTitle('Carevigate — путь пациента к приёму')
BG='F3F6FC';INK='152D48';MUT='53667E';BLUE='176CDD';PALE='E3EDFC';WHITE='FFFFFF';GREEN='166B56'
N=14
class Slide:
 def __init__(self,title,tag='CAREVIGATE'):
  self.s=prs.slides.add_slide(prs.slide_layouts[6]);self.s.background.fill.solid();self.s.background.fill.fore_color.rgb=RGBColor.from_string(BG)
  pdf.setFillColor('#'+BG);pdf.rect(0,0,960,540,fill=1,stroke=0)
  self.text(tag,44,24,870,18,10,BLUE,True)
  self.text(title,44,58,872,77,28,INK,True)
  self.text(f'Carevigate · обзор проекта · 27.11.2026',44,513,800,16,8,MUT)
  self.text(f'{len(prs.slides):02} / {N}',868,513,50,16,8,MUT)
 def box(self,x,y,w,h,fill=WHITE,r=True):
  sh=self.s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if r else MSO_SHAPE.RECTANGLE,Inches(x/72),Inches(y/72),Inches(w/72),Inches(h/72));sh.fill.solid();sh.fill.fore_color.rgb=RGBColor.from_string(fill);sh.line.fill.background()
  if r:
   try:sh.adjustments[0]=.12
   except:pass
  pdf.setFillColor('#'+fill);pdf.roundRect(x,540-y-h,w,h,12 if r else 0,stroke=0,fill=1)
 def text(self,t,x,y,w,h,size=16,color=INK,bold=False):
  # Wrap both exports identically using actual font metrics.
  font='CVB' if bold else 'CV';lines=[]
  for paragraph in t.split('\n'):
   line=''
   for word in paragraph.split():
    trial=(line+' '+word).strip()
    if line and pdfmetrics.stringWidth(trial,font,size)>w-4:lines.append(line);line=word
    else:line=trial
   lines.append(line)
  needed=len(lines)*size*1.28
  if needed>h+3:raise ValueError(f'Text overflow slide {len(prs.slides)}: {t[:60]} ({needed}>{h})')
  tx=self.s.shapes.add_textbox(Inches(x/72),Inches(y/72),Inches(w/72),Inches(h/72)).text_frame;tx.margin_left=tx.margin_right=tx.margin_top=tx.margin_bottom=0;tx.word_wrap=False
  for i,line in enumerate(lines):
   p=tx.paragraphs[0] if i==0 else tx.add_paragraph();p.text=line;p.font.name='DejaVu Sans';p.font.size=Pt(size);p.font.bold=bold;p.font.color.rgb=RGBColor.from_string(color);p.space_after=Pt(0);p.line_spacing=Pt(size*1.28)
   pdf.setFont(font,size);pdf.setFillColor('#'+color);pdf.drawString(x,540-y-size-i*size*1.28,line)
 def image(self,path,x,y,w,h):
  img=Image.open(path);iw,ih=img.size;ratio=min(w/iw,h/ih);dw,dh=iw*ratio,ih*ratio;x+=(w-dw)/2;y+=(h-dh)/2
  self.s.shapes.add_picture(str(path),Inches(x/72),Inches(y/72),width=Inches(dw/72),height=Inches(dh/72));pdf.drawImage(ImageReader(img),x,540-y-dh,dw,dh,mask='auto')
 def phone(self,file,x,y,h=365):
  w=h*390/844;self.box(x-7,y-7,w+14,h+14,INK);self.image(SCREEN/file,x,y,w,h)
 def card(self,title,body,x,y,w=270,h=145):
  self.box(x,y,w,h);self.text(title,x+20,y+18,w-40,52,18,INK,True);self.text(body,x+20,y+78,w-40,h-85,13,MUT)
 def end(self):pdf.showPage()

s=Slide('От поиска больницы до нужного кабинета','CAREVIGATE · МЕДИЦИНСКАЯ ПЛАТФОРМА')
s.text('Один понятный путь\nк приёму',44,145,510,110,34,INK,True)
s.text('Найти учреждение. Согласовать время. Подготовиться. Найти кабинет. Сохранить следующий шаг.',44,272,470,95,19,MUT)
s.box(44,407,458,54,BLUE);s.text('Веб-платформа · пациент, семья и клиника',61,424,428,25,14,WHITE,True)
s.phone('home-phone.png',690,132,350);s.end()

s=Slide('Проблема — не только записаться')
for i,(t,b) in enumerate([('До визита','Где принимают? Что взять с собой? Подтверждено ли время?'),('В больнице','Где регистратура и кабинет? Как пройти на другой этаж?'),('После визита','Где рекомендации? Как задать вопрос и не потерять историю?')]):s.card(t,b,44+i*292,149,270,209)
s.text('Carevigate объединяет организационные шаги вокруг приёма. Медицинские решения остаются за врачом.',60,407,840,66,20,BLUE,True);s.end()

s=Slide('Как работает путь пациента')
for i,(t,b) in enumerate([('1. Найти','Больница, поликлиника или клиника'),('2. Согласовать','Заявка и подтверждение времени'),('3. Подготовиться','Вопросы, документы и близкие'),('4. Прийти','План этажей и путь к кабинету')]):
 x=44+i*220;s.box(x,160,205,228);s.text(t,x+16,182,174,56,20,BLUE,True);s.text(b,x+16,250,174,105,16,MUT)
s.text('Одна история визита вместо нескольких несвязанных инструментов.',44,428,864,40,19,INK,True);s.end()

s=Slide('Главная страница: сразу понятно, с чего начать')
s.phone('home-phone.png',96,136,350)
s.text('Пять понятных действий',345,151,520,50,24,INK,True)
s.text('Больницы и клиники\nЗаписаться к врачу\nМои визиты\nЗадать вопрос ИИ\nНайти кабинет',345,222,500,190,20,BLUE)
s.text('Стоматология — отдельное направление в меню. Профиль, история и календарь общие для разных медицинских визитов.',345,420,510,66,13,MUT);s.end()

s=Slide('Больницы и клиники: вернуть поиск на видное место')
s.phone('facilities-phone.png',100,136,350)
s.text('Поиск без регистрации',345,150,530,45,24,INK,True)
s.text('Больницы, поликлиники, медицинские и онкологические центры, стоматология. Город и профиль помощи учитываются в поиске.',345,214,520,101,18,MUT)
s.text('Сейчас: внешние каталоги + учреждения, добавленные оператором.',345,338,520,59,17,BLUE,True)
s.text('Полный каталог внутри сайта ждёт API. Наличие карточки не означает партнёрство или свободный слот.',345,426,520,58,13,MUT);s.end()

s=Slide('Внутри здания: 2D и объёмная 3D-схема')
s.phone('route-2d-phone.png',92,137,330);s.phone('route-3d-phone.png',292,137,330)
s.text('Маршрут по шагам',520,145,385,42,23,INK,True)
s.text('Этажи и кабинеты\nВыбор исходной точки\nЛифт вместо лестницы\nГолосовые подсказки\nПоворот и масштаб 3D',520,215,380,173,17,MUT)
s.text('На экране учебный пример. Для реальной больницы нужен проверенный план; GPS внутри здания пока нет.',520,421,380,64,12,BLUE);s.end()

s=Slide('Визиты для себя и семьи — без дублирующих разделов')
s.phone('visits-phone.png',90,136,350);s.phone('calendar-phone.png',284,136,350)
s.text('Заявка → подтверждение → визит',510,146,390,70,23,INK,True)
s.text('Список — статусы и действия. Календарь — те же записи по дням. Семья, история и связь с клиникой доступны из контекста визита.',510,246,385,122,17,MUT)
s.text('Экраны показывают пустой пример аккаунта, без личных данных пациентов.',510,425,380,55,12,BLUE);s.end()

s=Slide('Клиника получает организационный инструмент')
s.card('Заявки и статусы','Администратор согласует время; пациент видит актуальный результат.',44,150,420,156)
s.card('Проверенные сотрудники','Выбор роли врача сам по себе не открывает доступ к пациентам.',490,150,420,156)
s.card('Планы и связь','Объяснения, документы и вопросы с понятными правами доступа.',44,327,420,156)
s.card('Схема здания','Маршрут публикуется после проверки плана сотрудником.',490,327,420,156);s.end()

s=Slide('Что готово — и что ещё нельзя обещать')
s.box(44,144,420,340);s.text('Реализовано в прототипе',65,166,380,40,21,GREEN,True)
s.text('Аккаунты и профиль\nЗаявки и статусы\nСемейный календарь\nДокументы и связь\n2D / 3D-движок маршрутов\nРазграничение доступа',65,235,370,206,17,MUT)
s.box(490,144,420,340);s.text('Нужно подключить и проверить',512,166,377,62,21,BLUE,True)
s.text('Партнёрские больницы и планы\nСвободные слоты из МИС\nДоставку напоминаний\nПлатёжный провайдер\nПользу в реальном пилоте',512,255,375,190,17,MUT);s.end()

s=Slide('Зачем этим пользоваться регулярно')
s.card('Пациенту','Меньше забытых шагов: записи, вопросы и рекомендации рядом.',44,150,270,190)
s.card('Семье','Приёмы близких и проверка времени в общем расписании.',336,150,270,190)
s.card('Клинике','Проверяем гипотезу: меньше ручных уточнений и потерянных заявок.',628,150,270,190)
s.text('Преимущество строится на удобном процессе и проверенных интеграциях, а не на обещании «ИИ, которого больше ни у кого нет».',55,391,845,82,19,BLUE,True);s.end()

s=Slide('Бизнес-модель: сначала доказать пользу')
s.card('Базовый доступ','Для пациента: поиск, заявки и базовая подготовка.',44,145,270,172)
s.card('Подписка клиники','Организация заявок, сотрудники, связь и схема здания.',336,145,270,172)
s.card('Внедрение','Подготовка и проверка плана здания, обучение сотрудников.',628,145,270,172)
s.text('Выручка пока не подтверждена. Цены и платные функции — гипотезы для интервью и пилота; оплата на сайте ещё не подключена.',55,359,845,80,19,BLUE,True)
s.text('Измерять: затраты на внедрение и поддержку, готовность клиники платить, удержание и стоимость привлечения.',55,456,845,35,12,MUT);s.end()

s=Slide('Первый пилот: одна клиника, измеримый результат')
s.text('План на 30 дней · целевые ориентиры, не текущая статистика',44,132,865,35,15,BLUE,True)
for i,(a,b) in enumerate([('1 учреждение','План этажей и ответственный сотрудник'),('30–50 пациентов','Согласие, наблюдение и обратная связь'),('3 сценария','Заявка, подготовка и поиск кабинета')]):s.card(a,b,44+i*292,198,270,186)
s.text('Критерии: доля завершённых сценариев, время поиска кабинета, обращения за помощью, готовность клиники платить. Сравнить с исходным процессом.',55,419,845,64,16,MUT);s.end()

s=Slide('Следующий этап: инфраструктура и доверие')
s.card('Домен и стабильность','HTTPS, OAuth-адреса, мониторинг и выбор тарифа без сна при необходимости.',44,144,420,157)
s.card('ИП и оплата','Выбор банка/эквайринга, договоры, чеки, возвраты и тестовый платёж.',490,144,420,157)
s.card('Права и данные','Проверка лицензий, оформление прав на код и бренд; политика данных и сроки хранения.',44,323,420,157)
s.card('Партнёрство','Соглашение с клиникой, проверенный план, сотрудники и сценарий пилота.',490,323,420,157);s.end()

s=Slide('Carevigate: следующий шаг к заботе')
s.image(ROOT/'demo/carevigate-logo.png',44,135,130,130)
s.text('Ищем клинику для первого пилота',207,151,665,88,31,INK,True)
s.text('Нужны ответственный сотрудник, план этажей и готовность проверить путь пациента на практике.',207,258,645,88,20,MUT)
s.box(44,397,864,83,BLUE);s.text('Мерей · основатель\nmitoshmen@gmail.com · dentalx-ai-update.onrender.com/demo/',65,414,820,53,16,WHITE)
s.end()
assert len(prs.slides)==N
prs.save(OUT/'Carevigate-презентация.pptx');pdf.save()
print('Created',OUT/'Carevigate-презентация.pptx');print('Created',OUT/'Carevigate-презентация.pdf')
