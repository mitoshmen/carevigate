# Three different ads, one per language (not translations of each other):
#   ru: "Don't google your symptoms" (AI assistant -> open clinics -> booking)
#   kk: "When did you last take mum to the doctor?" (booking for relatives, reminders)
#   en: "Just moved to Kazakhstan and need a doctor?" (English interface, open clinics, 3D route)
# Captions use the Latin brand; voices get a phonetic spelling.
TEXT = {
 "ru": {
  "k": "Не гугли свои симптомы! Серьёзно, стоп.",
  "a": "Спроси ИИ-помощника, к какому врачу идти. Он не ставит диагноз, но подскажет специалиста.",
  "b": "Покажет клиники рядом, которые открыты прямо сейчас.",
  "c": "И запишет на приём за минуту. А если тяжело дышать, звони сразу 103.",
  "o": "Carevigate. Открывается в браузере. Клиникам — бесплатный пилот. Carevigate точка ком.",
 },
 "kk": {
  "k": "Анаңды дәрігерге соңғы рет қашан апардың?",
  "a": "Carevigate-те жақындарыңды да бірнеше минутта жаза аласың.",
  "b": "Қабылдау туралы еске салу өзі келеді, ешкім ұмытпайды.",
  "c": "Клиниканы таңдап, уақытты көріп, қоңыраусыз жазыласың.",
  "o": "Carevigate. Браузерде ашылады. Клиникаларға тегін пилот. Carevigate нүкте ком.",
 },
 "en": {
  "k": "Just moved to Kazakhstan and need a doctor? Don't panic!",
  "a": "Open Carevigate in your browser. The app speaks English.",
  "b": "See which clinics are open right now, and find the nearest one.",
  "c": "Book a visit in a minute, and follow a 3D route right to the door.",
  "o": "Carevigate. Opens in your browser. Free pilot for clinics. Carevigate dot com.",
 },
}
BEATS = ["k", "a", "b", "c", "o"]
SPOKEN = {"ru": ("Carevigate", "Кэрвигейт"), "kk": ("Carevigate", "Кэрвигейт"), "en": ("Carevigate", "Care-vigate")}
