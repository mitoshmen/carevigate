# Three more ads: a different design and a different sphere per language.
#   ru: for clinic owners (no-shows, reminders, desk)      - light "Swiss" design
#   kk: dentistry (toothache -> open clinic -> request)     - yellow poster design
#   en: New Year check-up resolution                        - pastel festive chat design
# Captions use the Latin brand; voices get a phonetic spelling.
TEXT = {
 "ru": {
  "k": "Пациент не пришёл? Это ваши деньги.",
  "a": "Carevigate сам напоминает пациентам о приёме, а ваша регистратура не тратит время на звонки.",
  "b": "Заявки, расписание врачей и аналитика собраны в одном кабинете клиники.",
  "c": "Освободилось время? Лист ожидания сообщит пациентам, что его можно занять.",
  "o": "Carevigate. Для клиник — бесплатный пилот. Carevigate точка ком.",
 },
 "kk": {
  "k": "Тіс сыздап тұр ма? Күтпе!",
  "a": "Carevigate-те стоматологты таңдап, ең жақын ашық клиниканы көресің.",
  "b": "ЖИ көмекші қай дәрігерге баруды айтады, бірақ диагноз қоймайды.",
  "c": "Өтінімді кез келген уақытта жібер, клиника уақытты растайды. Ал тыныс алу қиын болса, бірден 103.",
  "o": "Carevigate. Браузерде ашылады. Клиникаларға тегін пилот. Carevigate нүкте ком.",
 },
 "en": {
  "k": "Your New Year's resolution takes just one minute!",
  "a": "Pick a clinic and a time in Carevigate. That is it.",
  "b": "You get a reminder before the visit, so you never forget.",
  "c": "Holiday schedules change, so book your check-up early.",
  "o": "Carevigate. Opens in your browser. Free pilot for clinics. Carevigate dot com.",
 },
}
BEATS = ["k", "a", "b", "c", "o"]
SPOKEN = {"ru": ("Carevigate", "Кэрвигейт"), "kk": ("Carevigate", "Кэрвигейт"), "en": ("Carevigate", "Care-vigate")}
