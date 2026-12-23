# Three vertical reels about the December functions: one topic, one language and one design each.
#   ru: CRM for clinic owners (paper chaos turns into order)   kk: health diary for patients (notebook)   en: treatment plan for clinics (metro map)
# "text" is what the viewer reads, "say" (if any) is the spelling the voice reads correctly.
C="Carevigate"
TEXT={
 "ru":{
  "k":"Пациент лечился у вас. И пропал.",
  "a":"Где он записан? В тетради, в чате или у кого-то в голове.",
  "b":"В Carevigate у каждого пациента своя карточка: все визиты и задачи рядом.",
  "c":"Он согласился на приглашение? Через полгода клиника увидит его в списке «Пора пригласить».",
  "d":"Не пришёл? Отметьте одной кнопкой. А отчёт скачайте в Excel.",
  "o":"Carevigate. Бесплатный пилот для клиник. Carevigate точка ком."},
 "kk":{
  "k":"Қашаннан бері мазалайды? Дәрігер сұрайды, ал сіз ұмытып қалдыңыз.",
  "a":"Енді бәрін есте сақтаудың қажеті жоқ. Carevigate-те көрсеткіштер күнделігі бар.",
  "b":"Жүктілік, эндокринолог, өкпе және аллергия, ұйқы және көңіл күй. Әрқайсысына бөлек бөлім.",
  "c":"Сандарды жазасыз, график өзі шығады.",
  "d":"Дәрігер нені көретінін өзіңіз шешесіз. Біреуін ашасыз, қалғаны жабық қалады.",
  "o":"Carevigate. Күнделік диагноз қоймайды, бірақ ұмыттырмайды. Carevigate нүкте ком."},
 "en":{
  "k":"Six rehab sessions. Two check-ups. Which one is next?",
  "a":"On a paper note, nobody remembers.",
  "b":"In Carevigate, the doctor sets every stage with its own date.",
  "c":"Need a course? Choose how many sessions and how often. The dates fill in by themselves.",
  "d":"The patient sees what is done and what comes next. Rehab, oncology, dentistry: any specialty.",
  "o":"Carevigate. Free pilot for clinics. Carevigate dot com."}}
SAY={"ru":[(C,"Кэрвигейт"),("Excel","Эксель")],"kk":[(C,"Керве гейт"),("Керве гейт-те","Керве гейтте")],"en":[(C,"Care-vigate"),("Rehab, oncology, dentistry: any specialty.","Rehab, oncology, dentistry. Any specialty.")]}
BEATS=list("kabcdo")
LIMIT={"ru":dict(k=4,a=5.2,b=6.2,c=7.4,d=5.4,o=7),"en":dict(k=5,a=3.4,b=5,c=6.6,d=7.4,o=7)}
def say(lang,k):
    t=TEXT[lang][k]
    for a,b in SAY[lang]:t=t.replace(a,b)
    return t
# The same lines cut into the pieces that change the picture.
PHRASES={
 "ru":{"k":["Пациент лечился у вас.","И пропал."],"a":["Где он записан?","В тетради,","в чате","или у кого-то в голове."],"b":["В Carevigate у каждого пациента своя карточка:","все визиты","и задачи рядом."],
  "c":["Он согласился на приглашение?","Через полгода","клиника увидит его в списке","«Пора пригласить»."],"d":["Не пришёл?","Отметьте одной кнопкой.","А отчёт скачайте в Excel."],"o":["Carevigate.","Бесплатный пилот для клиник.","Carevigate точка ком."]},
 "kk":{"k":["Қашаннан бері мазалайды?","Дәрігер сұрайды,","ал сіз ұмытып қалдыңыз."],"a":["Енді бәрін есте сақтаудың қажеті жоқ.","Carevigate-те көрсеткіштер күнделігі бар."],"b":["Жүктілік,","эндокринолог,","өкпе және аллергия,","ұйқы және көңіл күй.","Әрқайсысына бөлек бөлім."],
  "c":["Сандарды жазасыз,","график өзі шығады."],"d":["Дәрігер нені көретінін өзіңіз шешесіз.","Біреуін ашасыз,","қалғаны жабық қалады."],"o":["Carevigate.","Күнделік диагноз қоймайды, бірақ ұмыттырмайды.","Carevigate нүкте ком."]},
 "en":{"k":["Six rehab sessions.","Two check-ups.","Which one is next?"],"a":["On a paper note,","nobody remembers."],"b":["In Carevigate,","the doctor sets every stage","with its own date."],
  "c":["Need a course?","Choose how many sessions","and how often.","The dates fill in by themselves."],"d":["The patient sees what is done","and what comes next.","Rehab,","oncology,","dentistry:","any specialty."],"o":["Carevigate.","Free pilot for clinics.","Carevigate dot com."]}}
