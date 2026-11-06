(() => {
  'use strict';
  const copy = {
    ru: {
      standalone: 'Открыта копия интерфейса. Анализ рентгена, AI-чат и вход работают только на сервере Dental-X. Откройте адрес веб-платформы.',
      unavailable: 'Не удалось связаться с сервером Dental-X. Проверьте подключение и адрес сайта.',
      badResponse: 'По этому адресу сервер Dental-X не вернул данные. Возможно, открыт предпросмотр HTML или не настроен маршрут API. Откройте работающую веб-платформу.',
      invalidData: 'Сервер вернул неполные данные. Результат не получен. Попробуйте позже или сообщите администратору.',
      failed: 'Сервис сейчас недоступен. Попробуйте позже.'
    },
    en: {
      standalone: 'This is an interface copy. X-ray analysis, AI chat and sign-in require the Dental-X server. Open the deployed platform.',
      unavailable: 'Could not reach the Dental-X server. Check your connection and the site address.',
      badResponse: 'This address did not return Dental-X API data. You may be viewing an HTML preview, or the API route is missing. Open the deployed platform.',
      invalidData: 'The server returned incomplete data. No result was received. Try later or contact the administrator.',
      failed: 'The service is unavailable. Please try later.'
    },
    kk: {
      standalone: 'Бұл интерфейс көшірмесі. Рентгенді талдау, AI чат және кіру Dental-X серверін қажет етеді. Жарияланған платформаны ашыңыз.',
      unavailable: 'Dental-X серверіне қосылу мүмкін болмады. Қосылымды және сайт мекенжайын тексеріңіз.',
      badResponse: 'Бұл мекенжай Dental-X API деректерін қайтармады. HTML алдын ала көрінісі ашылған немесе API маршруты бапталмаған болуы мүмкін. Жұмыс істейтін платформаны ашыңыз.',
      invalidData: 'Сервер толық емес деректер қайтарды. Нәтиже алынбады. Кейінірек қайталаңыз немесе әкімшіге хабарласыңыз.',
      failed: 'Қызмет қазір қолжетімсіз. Кейінірек қайталаңыз.'
    }
  };
  function message(key) {
    let lang = document.documentElement.lang || 'ru';
    try { lang = localStorage.getItem('lang') || lang; } catch {}
    return (copy[lang] || copy.ru)[key];
  }
  function failure(code, key, status) {
    const error = new Error(message(key));
    error.code = code;
    if (status !== undefined) error.status = status;
    return error;
  }
  function isStandalone() {
    return window.DENTALX_STANDALONE === true || location.protocol === 'file:';
  }
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const positiveInteger = value => Number.isInteger(value) && value > 0;
  const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
  const validate = {
    health: data => data.status === 'ok' && typeof data.model_available === 'boolean' && typeof data.gemini === 'boolean',
    detect: data => positiveInteger(data.width) && positiveInteger(data.height) &&
      Array.isArray(data.detections) && data.detections.length <= 1000 &&
      record(data.summary) && data.summary.total === data.detections.length &&
      data.detections.every(item => record(item) && typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(item.id) &&
        typeof item.label === 'string' && item.label.trim().length > 0 && item.label.length <= 200 && !/[<>&]/.test(item.label) &&
        finite(item.conf) && item.conf >= 0 && item.conf <= 1 &&
        ['x1','x2','y1','y2'].every(key => finite(item[key])) &&
        item.x1 >= 0 && item.y1 >= 0 && item.x2 >= item.x1 && item.y2 >= item.y1 &&
        item.x2 <= data.width && item.y2 <= data.height),
    chat: data => typeof data.reply === 'string' && data.reply.trim().length > 0 && data.source === 'gemini' &&
      typeof data.model === 'string' && data.model.trim().length > 0 && uuid(data.response_id),
    report: data => data.status === 'received'
  };
  async function requestJSON(url, options = {}, validator) {
    if (isStandalone()) throw failure('standalone', 'standalone');
    let response;
    try { response = await fetch(url, options); }
    catch (error) { if (error.name === 'AbortError') throw error; throw failure('unavailable', 'unavailable'); }
    const type = (response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
    if (!(type === 'application/json' || /^application\/[a-z0-9.+-]+\+json$/.test(type))) {
      throw failure('bad_response', 'badResponse', response.status);
    }
    let data;
    try { data = await response.json(); }
    catch { throw failure('bad_response', 'badResponse', response.status); }
    if (!record(data)) throw failure('invalid_data', 'invalidData', response.status);
    if (!response.ok) {
      const safe = typeof data.error === 'string' && data.error.trim() && data.error.length <= 600 && !/[<>]/.test(data.error);
      const error = failure('server_error', 'failed', response.status);
      if (safe) error.message = data.error;
      throw error;
    }
    if (validator && !validator(data)) throw failure('invalid_data', 'invalidData', response.status);
    return data;
  }
  window.DentalXApi = Object.freeze({ requestJSON, isStandalone, validate, message });
})();
