# Explainer ad (about 45 s): captions use the Latin brand; voices get a phonetic spelling (see voice_ex.py)
TEXT = {
 "ru": {
  "h":  "Записаться к врачу — то занято, то непонятно, куда идти. А в большой клинике ещё и кабинет не найти.",
  "w":  "Carevigate — сервис, который проводит пациента от записи до двери нужного кабинета.",
  "s1": "Выберите частную клинику рядом, отправьте заявку и подберите время. ИИ-помощник подскажет, к какому врачу идти и как подготовиться. Диагнозы он не ставит.",
  "s2": "Клиника подтвердит запись, а вы получите напоминание. Опаздываете? Одна кнопка, и клиника знает.",
  "s3": "В клинике откройте маршрут: трёхмерная схема ведёт от входа, на лифте, до двери кабинета.",
  "s4": "А клиника получает свой кабинет: заявки, расписание врачей, клиенты и задачи, аналитику и отзывы.",
  "o":  "Carevigate. Открывается в браузере, на русском, казахском и английском. Клиникам — бесплатный пилот. Carevigate точка ком.",
 },
 "kk": {
  "h":  "Дәрігерге жазылу — бірде бос емес, бірде қайда баруды білмейсіз. Ал үлкен клиникада кабинетті табу да қиын.",
  "w":  "Carevigate — пациентті жазылудан бастап керекті кабинеттің есігіне дейін жеткізетін сервис.",
  "s1": "Жақын жердегі жеке клиниканы таңдап, өтінім жіберіңіз және уақытты белгілеңіз. ЖИ-көмекші қай дәрігерге бару керегін және қалай дайындалуды айтады. Диагноз қоймайды.",
  "s2": "Клиника жазылуды растайды, ал сізге ескертпе келеді. Кешігіп барасыз ба? Бір батырма, және клиника біледі.",
  "s3": "Клиникада бағытты ашыңыз: үш өлшемді сызба кіреберістен лифтімен кабинеттің есігіне дейін апарады.",
  "s4": "Ал клиника өз кабинетін алады: өтінімдер, дәрігерлер кестесі, клиенттер мен тапсырмалар, аналитика және пікірлер.",
  "o":  "Carevigate. Браузерде ашылады, орыс, қазақ және ағылшын тілдерінде. Клиникаларға — тегін пилот. Carevigate нүкте ком.",
 },
 "en": {
  "h":  "Booking a doctor: the line is busy, and in a big clinic you can't even find the office.",
  "w":  "Carevigate is a service that takes a patient from booking to the door of the right office.",
  "s1": "Pick a private clinic nearby, send a request and choose a time. The AI assistant suggests which doctor to see and how to prepare. It does not give diagnoses.",
  "s2": "The clinic confirms the booking and you get a reminder. Running late? One button, and the clinic knows.",
  "s3": "Inside the clinic, open the route: a 3D plan leads from the entrance, by lift, right to the door.",
  "s4": "And the clinic gets its own panel: requests, doctors' schedules, clients and tasks, analytics and reviews.",
  "o":  "Carevigate. Opens in your browser, in Russian, Kazakh and English. A free pilot for clinics. Carevigate dot com.",
 },
}
BEATS = ["h","w","s1","s2","s3","s4","o"]
# spoken forms of the brand
SPOKEN = {"ru": ("Carevigate","Кэрвиге́йт"), "kk": ("Carevigate","Кэрвигейт"), "en": ("Carevigate","Care-vigate")}
